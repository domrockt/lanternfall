/**
 * K4 (Lane m11-render3d-res-stufen-auto): Pins für die automatische
 * Render-Stufen-Wahl (`pickAutoResStage`) und die HP-Box-Messlatte
 * (`hudHpBoxCss`).
 *
 * Verträge (Briefing Abnahme 1–3):
 *  - explizites `?res=…` gewinnt IMMER (Verhalten unverändert, hier: Quell-Audit
 *    von resolveResStage — der Param-Pfad wurde nicht angefasst),
 *  - Zielgerät (1280 CSS × dpr 2) bleibt `native` (bitgleich),
 *  - 640×360-Fenster: kleinere Stufe mit HUD-Kern >= 8 CSS-px,
 *  - 1280×720: wie vorher `native`.
 */
import { describe, expect, it } from "vitest";
// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt fs/path bereit.
import { readFileSync } from "node:fs";
// @ts-ignore
import { fileURLToPath } from "node:url";
import {
  HUD_HP_BOX_CONTENT_PX,
  HUD_MIN_HP_CSS_PX,
  hudHpBoxCss,
  pickAutoResStage,
} from "../src/render3d/main";
import { hudContentScaleStep, hudShownScale, hudDisplayScale } from "../src/render3d/hud";

const MAIN_SOURCE = readFileSync(fileURLToPath(new URL("../src/render3d/main.ts", import.meta.url)), "utf8");
// K0-Probe misst die HP-Box MIT 1 px Rand je Seite (11 Content-px), die Karte
// nennt die 9-px-HP-Box. Beide beschreiben dieselbe Zone: Probe-Wert = 11/9 ×
// Messlatte (K0: Pad 11,0 px Probe ≙ 9,0 px Metrik).
const PROBE_HP_BOX_PAD_RATIO = 11 / 9;

describe("pickAutoResStage — K0-Zahlen als Messlatte", () => {
  it("640x360-Fenster (dpr 1): waehlt 640 und HUD-Kern >= 8 CSS-px", () => {
    const stage = pickAutoResStage(640, 360, 1);
    expect(stage).toBe("640");
    expect(hudHpBoxCss(640, 360, { w: 640, h: 360 }, 1)).toBeGreaterThanOrEqual(8);
  });

  it("640x360-Fenster: native waere unlesbar (K0-Probe: 4,95 CSS-px mit Rand)", () => {
    const hpNative = hudHpBoxCss(640, 360, { w: 2560, h: 1600 }, 1);
    expect(hpNative).toBeLessThan(8);
    // 9-px-Metrik 4,05 ≙ K0-Probe 4,95 (4,05 × 11/9)
    expect(hpNative).toBeCloseTo(4.05, 2);
    expect(hpNative * PROBE_HP_BOX_PAD_RATIO).toBeCloseTo(4.95, 1);
  });

  it("960x540-Fenster (dpr 1): waehlt 960 (native nur 6,08 Metrik ≙ 7,43 Probe)", () => {
    expect(pickAutoResStage(960, 540, 1)).toBe("960");
    const hpNative = hudHpBoxCss(960, 540, { w: 2560, h: 1600 }, 1);
    expect(hpNative).toBeLessThan(8);
    expect(hpNative * PROBE_HP_BOX_PAD_RATIO).toBeCloseTo(7.43, 1);
    expect(hudHpBoxCss(960, 540, { w: 960, h: 540 }, 1)).toBeGreaterThanOrEqual(8);
  });

  it("Zielgeraet 1280 CSS x dpr 2: unveraendert native (bitgleich, K0-Probe 11,0 px)", () => {
    expect(pickAutoResStage(1280, 800, 2)).toBe("native");
    expect(hudHpBoxCss(1280, 800, { w: 2560, h: 1600 }, 2)).toBeCloseTo(9, 5);
    expect(hudHpBoxCss(1280, 800, { w: 2560, h: 1600 }, 2) * PROBE_HP_BOX_PAD_RATIO)
      .toBeCloseTo(11, 5);
  });

  it("1280x720 dpr 1: wie vorher native", () => {
    expect(pickAutoResStage(1280, 720, 1)).toBe("native");
    expect(hudHpBoxCss(1280, 720, { w: 2560, h: 1600 }, 1)).toBeGreaterThanOrEqual(8);
  });

  it("2560x1600 dpr 1 und 1920x1080: native bleibt", () => {
    expect(pickAutoResStage(2560, 1600, 1)).toBe("native");
    expect(pickAutoResStage(1920, 1080, 1)).toBe("native");
  });

  it("Degenerierter Viewport (0 px): native statt Absturz", () => {
    expect(pickAutoResStage(0, 0, 2)).toBe("native");
    expect(pickAutoResStage(800, 0, 1)).toBe("native");
  });

  it("Mini-Viewport (unter jeder Stufe): groesste HP-Box statt native-Fallback", () => {
    const stage = pickAutoResStage(320, 200, 1);
    expect(stage).not.toBe("native");
    expect(hudHpBoxCss(320, 200, { w: 640, h: 360 }, 1))
      .toBeGreaterThan(hudHpBoxCss(320, 200, { w: 2560, h: 1600 }, 1));
  });
});

describe("Vertrag: explizites ?res gewinnt IMMER", () => {
  it("resolveResStage prueft den Param VOR der Automatik und behaelt die Whitelist", () => {
    // Quell-Audit (kein DOM in node): Param-Pfad unveraendert, native-Fallback
    // fuer unbekannte Werte, Automatik nur im leeren/fehlenden Fall.
    const body = MAIN_SOURCE.slice(MAIN_SOURCE.indexOf("function resolveResStage"));
    const paramCheck = body.indexOf('get("res")');
    const autoCall = body.indexOf("pickAutoResStage(");
    expect(paramCheck).toBeGreaterThanOrEqual(0);
    expect(autoCall).toBeGreaterThan(paramCheck);
    expect(body).toContain("if (value in RES_STAGES) return value as ResStage;");
    expect(body).toContain("verwende native");
  });

  it("Stufen-Tabelle enthaelt die kleinen Stufen und alle Alt-Stufen", () => {
    for (const key of ['native:', '"75":', '"50":', "host:", '"960":', '"640":']) {
      expect(MAIN_SOURCE).toContain(key);
    }
    expect(MAIN_SOURCE).toContain("w: 640, h: 360");
    expect(MAIN_SOURCE).toContain("w: 960, h: 540");
  });
});

describe("Messlatte selbst (K0-Konsistenz)", () => {
  it("HP-Box = 9 Content-px, Lesbarkeitsgrenze 8 CSS-px", () => {
    expect(HUD_HP_BOX_CONTENT_PX).toBe(9);
    expect(HUD_MIN_HP_CSS_PX).toBe(8);
  });

  it("hudHpBoxCss nutzt dieselbe Kette wie resize() (k * shown)", () => {
    const w = 960, h = 540, stage = { w: 1280, h: 720 };
    const k = hudContentScaleStep(stage.w, stage.h);
    const shown = hudShownScale(w, h, stage.w, stage.h, hudDisplayScale(w, h, stage.w, stage.h, 1));
    expect(hudHpBoxCss(w, h, stage, 1)).toBeCloseTo(9 * k * shown, 6);
  });
});
