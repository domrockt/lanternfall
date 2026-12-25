/** Aufloesung, dynamische Skalierung und HUD-Layout (unabhaengig von der Szene). */
import * as THREE from "three";
import type { AppContext } from "./context";
import { hudCssLayout, surfaceSizeFor } from "./profile";
import { validResolution } from "./shared";
import { DamageNumberLayer } from "../damageNumbers";

// K149: 1440x900 (0.5625 auf dem Redmi Pad Pro 2560x1600) hielt auf dem
// Geraet bei 7:00/15:00 nicht (7/12 bzw. 4/12 Fenster >37 ms, 1%-Low 20);
// daher zurueck auf die Untergrenze 1280x800 (0.5), 30 fps reichen (Vorgabe).
export const TABLET_RES_MIN = 0.5;
export const TABLET_RES_MAX = 0.5;

export function createResolution(ctx: AppContext) {
  const { profile, q, renderer, post, camera, canvas, stage, hudOverlay } = ctx;
  const tabletQuality = profile.tablet;
  const resFactor = profile.resFactor;
  const dprNow = (): number => (typeof devicePixelRatio === "number" && devicePixelRatio > 0 ? devicePixelRatio : 1);
  const initSurf = ctx.initSurf as { w: number; h: number };
  const lowRes = ctx.lowRes as { w: number; h: number };
  const hudRes = ctx.hudRes as { w: number; h: number };
  const damageNumbers = new DamageNumberLayer(stage);
  ctx.damageNumbers = damageNumbers;
  let hudDrawScale = 1;
  // Ultra haelt volle Aufloesung (kein dynamisches Herunterskalieren).
  let dynResEnabled = q.get("dynres") !== "0" && !profile.ultra;
  let dynScale = 1;
  let tabletRes = TABLET_RES_MAX; // K120: fest 1280x800 (0.5), auch bei >45 Gegnern
  let frameMsEma = 16;
  let dynResTicks = 0;
  let baseSurf = { ...initSurf };
  let manualSize: { w: number; h: number } | null = null;

  function applySceneSize(w: number, h: number): void {
    if (tabletQuality) {
      // K120: Szene + Composite in 1280x800 (0.5); der Browser/Compositor
      // skaliert bilinear auf 2560x1600. Vorher kostete der 2560x1600-Endpass
      // mit SGSR1 ~2 ms/Bild; das HUD bleibt nativ 2560x1600 (scharf).
      renderer.setSize(w, h, false);
      post.resize(w, h);
      post.setUpscaleMode("linear");
    } else {
      renderer.setSize(w, h, false);
      post.resize(w, h);
    }
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    lowRes.w = w;
    lowRes.h = h;
  }

  function layoutHud(cssW: number, cssH: number): void {
    const L = hudCssLayout(cssW, cssH, dprNow());
    hudRes.w = L.contentW;
    hudRes.h = L.contentH;
    hudDrawScale = L.drawScale;
    canvas.style.width = `${cssW}px`;
    canvas.style.height = `${cssH}px`;
    stage.style.width = `${cssW}px`;
    stage.style.height = `${cssH}px`;
    hudOverlay.resize(L.backingW, L.backingH, L.cssScale, L.contentW, L.contentH);
    damageNumbers.resize(cssW, cssH, dprNow());
  }

  function resize(): void {
    const cssW = Math.max(1, window.innerWidth);
    const cssH = Math.max(1, window.innerHeight);
    if (tabletQuality) {
      baseSurf = surfaceSizeFor(cssW, cssH, dprNow(), tabletRes);
      applySceneSize(manualSize ? manualSize.w : baseSurf.w, manualSize ? manualSize.h : baseSurf.h);
    } else {
      baseSurf = surfaceSizeFor(cssW, cssH, dprNow(), resFactor);
      const w = manualSize ? manualSize.w : Math.max(1, Math.round(baseSurf.w * dynScale));
      const h = manualSize ? manualSize.h : Math.max(1, Math.round(baseSurf.h * dynScale));
      applySceneSize(w, h);
    }
    layoutHud(cssW, cssH);
  }
  window.addEventListener("resize", () => {
    manualSize = null;
    resize();
  });
  resize();

  function setResolution(w: number, h: number): void {
    if (!validResolution(w, h)) {
      console.warn(`[lf3d] setResolution verworfen (nicht-finit/<1): ${String(w)}x${String(h)}`);
      return;
    }
    manualSize = { w, h };
    applySceneSize(w, h);
    layoutHud(Math.max(1, window.innerWidth), Math.max(1, window.innerHeight));
  }

  function updateDynRes(dt: number): void {
    // K120: Tablet bleibt fest auf 1280x800 (0.5) — auch bei 60 Gegnern.
    // Gespart wird ueber LRZ/Reihenfolge, weniger Bodenkosten und Gegner-LOD,
    // nicht ueber die Aufloesung.
    if (tabletQuality) return;
    if (!(dynResEnabled && !manualSize && !tabletQuality)) return;
    frameMsEma = frameMsEma * 0.92 + Math.min(100, dt * 1000) * 0.08;
    if (++dynResTicks >= 45) {
      dynResTicks = 0;
      const target = frameMsEma > 24
        ? Math.max(0.7, dynScale - 0.06)
        : frameMsEma < 15 ? Math.min(1, dynScale + 0.04) : dynScale;
      if (Math.abs(target - dynScale) >= 0.02) {
        dynScale = target;
        applySceneSize(
          Math.max(1, Math.round(baseSurf.w * dynScale)),
          Math.max(1, Math.round(baseSurf.h * dynScale)),
        );
      }
    }
  }

  const handle = {
    resize,
    setResolution,
    applySceneSize,
    layoutHud,
    updateDynRes,
    update(dt: number) { updateDynRes(dt); },
    get hudDrawScale() { return hudDrawScale; },
    get dynResEnabled() { return dynResEnabled; },
    get dynScale() { return tabletQuality ? tabletRes : dynScale; },
    setEnabled(on: boolean) {
      dynResEnabled = !!on;
      if (!dynResEnabled) {
        if (tabletQuality) {
          tabletRes = Math.max(TABLET_RES_MIN, Math.min(TABLET_RES_MAX, resFactor));
          if (!manualSize) resize();
        } else if (dynScale !== 1) {
          dynScale = 1;
          if (!manualSize) resize();
        }
      }
      return dynResEnabled;
    },
  };
  ctx.resolution = handle;
  return handle;
}

export const name = "resolution";
export const create = createResolution;
