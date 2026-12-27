/** Aufloesung, dynamische Skalierung und HUD-Layout (unabhaengig von der Szene). */
import * as THREE from "three";
import type { AppContext } from "./context";
import { hudCssLayout, surfaceSizeFor } from "./profile";
import { validResolution } from "./shared";
import { DamageNumberLayer } from "../damageNumbers";

// K149: 1440x900 (0.5625 auf dem Redmi Pad Pro 2560x1600) hielt auf dem
// Geraet bei 7:00/15:00 nicht (7/12 bzw. 4/12 Fenster >37 ms, 1%-Low 20);
// daher zurueck auf die Untergrenze 1280x800 (0.5), 30 fps reichen (Vorgabe).
// K522: dynres darf am Tablet sanft in 40-px-Stufen bis 1120x700 (0.4375)
// regeln, nie darunter und hoechstens eine Stufe je 2 s.
// K566: eine Stufe tiefer nur in Spitzen (5:00/8:00 ueber 3 % >40 ms):
// 1120x700 (0.4375), hoechstens eine Stufe je 2 s und nur wenn das 2-s-
// Fenster schon spaete Bilder (>40 ms) oder Mittel >34 ms hat. 1080x675 /
// 1040x650 (K566-Zwischenstand) verletzten den K466-Waechter h>=700
// ("TABLET ZU GROB") und machten Geraetebelege ungueltig.
export const TABLET_RES_MIN = 0.4375; // 1120x700 bei 2560x1600
export const TABLET_RES_MAX = 0.5;    // 1280x800
export const TABLET_RES_STEP = 0.015625; // 40x25 px je Stufe (1240, 1200, 1160, 1120)
const TABLET_DYN_STEP_MS = 2000;
const TABLET_DYN_UP_MS = 20000;

export function createResolution(ctx: AppContext) {
  const { profile, q, renderer, post, camera, canvas, stage, hudOverlay } = ctx;
  const tabletQuality = profile.tablet;
  const resFactor = profile.resFactor;
  const dprNow = (): number => (typeof devicePixelRatio === "number" && devicePixelRatio > 0 ? devicePixelRatio : 1);
  const initSurf = ctx.initSurf as { w: number; h: number };
  const lowRes = ctx.lowRes as { w: number; h: number };
  const hudRes = ctx.hudRes as { w: number; h: number };
  const damageNumbers = new DamageNumberLayer(stage, { tablet: tabletQuality });
  ctx.damageNumbers = damageNumbers;
  let hudDrawScale = 1;
  // Ultra haelt volle Aufloesung (kein dynamisches Herunterskalieren).
  let dynResEnabled = q.get("dynres") !== "0" && !profile.ultra;
  let dynScale = 1;
  let tabletRes = TABLET_RES_MAX; // K120: fest 1280x800 (0.5), auch bei >45 Gegnern
  let frameMsEma = tabletQuality ? 33.3 : 16;
  let dynResTicks = 0;
  let baseSurf = { ...initSurf };
  let manualSize: { w: number; h: number } | null = null;
  // K522: Tablet-Fenster (2 s) fuer sanfte dynres-Regelung.
  let tabWinStart = 0;
  let tabWinSum = 0;
  let tabWinN = 0;
  let tabWinLate = 0;
  let tabLastChange = 0;
  const nowMs = (): number => (typeof performance !== "undefined" ? performance.now() : Date.now());

  function applySceneSize(w: number, h: number): void {
    if (tabletQuality) {
      // K477: Szene und Endpass 1280x800 (Ausgabe-Leinwand = Szenengroesse),
      // HUD bleibt nativ ueber layoutHud; Composite/Fog/Korn kosten am Redmi
      // sonst 2,7 ms fuer 4x so viele Pixel (K477-Hebel dsf1).
      renderer.setSize(w, h, false);
      post.resize(w, h);
      post.setOutputSize(w, h);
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
      // K522/K566: volle Tablet-Flaeche x tabletRes (0.4375..0.5 = 1120x700..1280x800);
      // surfaceSizeFor kappt bei 0.5 (K120), deshalb hier ohne diese Untergrenze.
      const full = surfaceSizeFor(cssW, cssH, dprNow(), 1);
      baseSurf = {
        w: Math.max(1, Math.round(full.w * tabletRes)),
        h: Math.max(1, Math.round(full.h * tabletRes)),
      };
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
    if (tabletQuality) {
      // K522: sanfte Stufen statt 33/50-Wechsel. 2-s-Fenster aus echten
      // Bildabstaenden: Mittel > 34,2 ms oder viele spaete Bilder -> eine
      // Stufe (40 px) herunter, hoechstens je 2 s, nie unter 1120x700 (K566/K466).
      // Erst nach 8 s ruhigem 30er-Takt wieder eine Stufe hoch.
      if (!(dynResEnabled && !manualSize)) return;
      const ms = Math.max(0, Math.min(250, dt * 1000));
      if (ms <= 0) return;
      const now = nowMs();
      // Sprung/Stall (skipTo, Resume, >150 ms): kein Takt-Bild, Fenster neu.
      if (ms > 150) {
        tabWinStart = now; tabWinSum = 0; tabWinN = 0; tabWinLate = 0;
        return;
      }
      // Nach einer Stufe 2 s Ruhe: der Aufloesungswechsel selbst kostet ein
      // ~50-ms-Bild und darf nicht sofort die naechste Stufe ausloesen.
      if (tabLastChange > 0 && now - tabLastChange < TABLET_DYN_STEP_MS) {
        tabWinStart = now; tabWinSum = 0; tabWinN = 0; tabWinLate = 0;
        return;
      }
      if (tabWinStart === 0) { tabWinStart = now; tabWinSum = 0; tabWinN = 0; tabWinLate = 0; }
      tabWinSum += ms; tabWinN++;
      if (ms > 40) tabWinLate++;
      if (now - tabWinStart < TABLET_DYN_STEP_MS) return;
      const avg = tabWinSum / Math.max(1, tabWinN);
      const late = tabWinLate;
      tabWinStart = now; tabWinSum = 0; tabWinN = 0; tabWinLate = 0;
      // Ein spaetes Bild (>40 ms) oder Mittel >34,0 ms: eine Stufe (40 px)
      // sanft herunter, hoechstens je 2 s, nie unter 1120x700 (K566/K466).
      if ((late >= 1 || avg > 34.0) && tabletRes > TABLET_RES_MIN + 1e-6) {
        tabletRes = Math.max(TABLET_RES_MIN, +(tabletRes - TABLET_RES_STEP).toFixed(6));
        tabLastChange = now;
        resize();
      } else if (avg <= 33.7 && late === 0 && tabletRes < TABLET_RES_MAX - 1e-6 && now - tabLastChange >= TABLET_DYN_UP_MS) {
        tabletRes = Math.min(TABLET_RES_MAX, +(tabletRes + TABLET_RES_STEP).toFixed(6));
        tabLastChange = now;
        resize();
      }
      return;
    }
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
          tabletRes = TABLET_RES_MAX;
          tabLastChange = nowMs();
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
