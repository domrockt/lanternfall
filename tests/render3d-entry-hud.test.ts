/**
 * M6-m11-render3d-entry-hud K2: HUD-Kern im Bind-Entry (gepinnter Vertrag).
 *
 * K0-Befund (docs/lanes/m11-render3d-entry-hud.md): Quelle + ViewModel + Draw
 * waren vollstaendig, aber die Buehne war groesser als der Viewport und wurde
 * zentriert → der oben verankerte HUD-Kern lag ausserhalb (0 sichtbare Pixel).
 *
 * Gepinnt wird hier:
 * 1. Anzeige-Skala (hudShownScale): Stufe-0-Fall wird auf den Viewport-Fit
 *    geklemmt, ganzzahlige Geraete-Stufen bleiben unveraendert,
 * 2. die Kern-Zonen (Strip, HP, XP, Level, Timer) liegen nach dem Klemm-Fit
 *    im Viewport (die oberste Zeile ist sichtbar, nicht negativ),
 * 3. der Bind-Entry-Zustand plant genau diese Zonen sichtbar (deckende Ops,
 *    Texte "HP"/"LV n"/Timer) und crisp (auditHudOps leer),
 * 4. Level-up-Panel und Boss-Banner ueberlappen KEINE Kernzone.
 */
import { describe, expect, it } from "vitest";
import {
  auditHudOps,
  bossBannerViewModel,
  createHudTextCache,
  demoHudCoreState,
  demoLevelupPanelFields,
  GLYPH_ADVANCE,
  GLYPH_H,
  hudContentScaleStep,
  hudOverlaySize,
  hudShownScale,
  hudViewModelWithBoss,
  levelupPanelViewModel,
  planHudOverlay,
  type BossBannerViewModel,
  type HudOp,
  type HudTextCache,
  type RasterTarget,
} from "../src/render3d/hud";
import type { AnchorBox } from "../src/ui/hud-core";

/** Fake-Rasterer (kein document noetig) — Muster render3d-hud-bind.test.ts. */
function fakeCache(): HudTextCache {
  return createHudTextCache((_k, _c, text): RasterTarget => ({
    width: text.length * GLYPH_ADVANCE,
    height: GLYPH_H,
  }));
}

/** Rechtecke ueberlappen sich (halboffene Intervalle, Kante zaehlt nicht). */
function overlaps(a: AnchorBox, b: AnchorBox): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

function opAreaInZone(op: HudOp, zone: AnchorBox): number {
  if (op.kind === "text" || op.kind === "textScaled") {
    const scale = op.kind === "textScaled" ? op.scale : 1;
    const w = op.text.length * GLYPH_ADVANCE * scale;
    const h = GLYPH_H * scale;
    if (!(op.x < zone.x + zone.w && zone.x < op.x + w)) return 0;
    if (!(op.y < zone.y + zone.h && zone.y < op.y + h)) return 0;
    return (Math.min(op.x + w, zone.x + zone.w) - Math.max(op.x, zone.x))
      * (Math.min(op.y + h, zone.y + zone.h) - Math.max(op.y, zone.y));
  }
  if (!(op.x < zone.x + zone.w && zone.x < op.x + op.w)) return 0;
  if (!(op.y < zone.y + zone.h && zone.y < op.y + op.h)) return 0;
  return (Math.min(op.x + op.w, zone.x + zone.w) - Math.max(op.x, zone.x))
    * (Math.min(op.y + op.h, zone.y + zone.h) - Math.max(op.y, zone.y));
}

/** Kernzonen des Bind-Entry-HUD (aus dem ECHTEN ViewModel, nicht aus Doku). */
function coreZones(width: number, height: number): Record<string, AnchorBox> {
  const vm = hudViewModelWithBoss(width, height, demoHudCoreState(95.4));
  const level = vm.top.level;
  const timer = vm.top.timer;
  return {
    strip: vm.strip,
    hp: vm.hp.box,
    xp: vm.xp.bg,
    level: {
      x: Math.min(level.box.x, level.box.x), y: level.box.y,
      w: level.text.length * GLYPH_ADVANCE, h: GLYPH_H,
    },
    timer: {
      x: timer.box.x + Math.floor((timer.box.w - timer.text.length * GLYPH_ADVANCE) / 2),
      y: timer.box.y,
      w: timer.text.length * GLYPH_ADVANCE, h: GLYPH_H,
    },
  };
}

describe("render3d-entry-hud K1: Anzeige-Skala klemmt auf den Viewport", () => {
  it("1280x720-Fenster mit native-Backing (2560x1600): exakter Fit 0,45 statt Ueberlauf", () => {
    const shown = hudShownScale(1280, 720, 2560, 1600, 1);
    expect(shown).toBeCloseTo(0.45, 10);
    expect(2560 * shown).toBeLessThanOrEqual(1280);
    expect(1600 * shown).toBeLessThanOrEqual(720);
  });

  it("640x360-Fenster: native-Backing 0,225, res=host (1280x720) 0,5", () => {
    expect(hudShownScale(640, 360, 2560, 1600, 1)).toBeCloseTo(0.225, 10);
    expect(hudShownScale(640, 360, 1280, 720, 1)).toBeCloseTo(0.5, 10);
  });

  it("laesst passende Geraete-Stufen unveraendert (Redmi Pad: 1280x800 CSS, dpr 2)", () => {
    expect(hudShownScale(1280, 800, 2560, 1600, 0.5)).toBe(0.5);
    expect(hudShownScale(1920, 1080, 640, 360, 3)).toBe(3);
    expect(hudShownScale(1280, 720, 1280, 720, 1)).toBe(1);
  });

  it("degenerierter Viewport (0 px) klemmt nicht", () => {
    expect(hudShownScale(0, 0, 2560, 1600, 1)).toBe(1);
  });

  it("HUD-Backing liegt in Anzeige-Geraetepixeln (1:1-Raster, k=1 im Fit-Fall)", () => {
    // Zielgeraet: Backing = Anzeige-Geraetepixel -> bitgleich zum Szenen-Backing.
    expect(hudOverlaySize(2560, 1600, 0.5, 2)).toEqual({ w: 2560, h: 1600, scale: 0.5 });
    // 1280x720-Fenster/native: 1152x720 Anzeige -> k=1 (Glyphen 5x7, kein Downscale).
    const fit = hudOverlaySize(2560, 1600, 0.45, 1);
    expect(fit).toEqual({ w: 1152, h: 720, scale: 1 });
    expect(hudContentScaleStep(fit.w, fit.h)).toBe(1);
    // 640x360/host: HUD 1:1 in 640x360 statt 0,5-Downscale.
    const small = hudOverlaySize(1280, 720, 0.5, 1);
    expect(small).toEqual({ w: 640, h: 360, scale: 1 });
    expect(hudContentScaleStep(small.w, small.h)).toBe(1);
    // 1280x720/host bleibt 1:1.
    expect(hudOverlaySize(1280, 720, 1, 1)).toEqual({ w: 1280, h: 720, scale: 1 });
    // CSS-Rechteck des HUD-Canvas == Szenen-Rechteck (kein Versatz).
    for (const [rw, rh, shown, dpr] of [[2560, 1600, 0.5, 2], [2560, 1600, 0.45, 1], [1280, 720, 0.5, 1]] as const) {
      const o = hudOverlaySize(rw, rh, shown, dpr);
      expect(o.w * o.scale).toBeCloseTo(rw * shown, 6);
      expect(o.h * o.scale).toBeCloseTo(rh * shown, 6);
    }
  });

  it("Kern-Zonen liegen nach dem Klemm-Fit im Viewport (oberste Zeile >= 0, Hoehe > 0)", () => {
    for (const [vw, vh, rw, rh] of [[1280, 720, 2560, 1600], [640, 360, 2560, 1600], [640, 360, 1280, 720]] as const) {
      const shown = hudShownScale(vw, vh, rw, rh, 1);
      const k = hudContentScaleStep(rw, rh);
      const cssH = rh * shown;
      const yOff = (vh - cssH) / 2; // body: flex center
      expect(yOff).toBeGreaterThanOrEqual(-0.001);
      const zones = coreZones(Math.floor(rw / k), Math.floor(rh / k));
      for (const [name, z] of Object.entries(zones)) {
        const top = yOff + z.y * k * shown;
        const bottom = yOff + (z.y + z.h) * k * shown;
        expect(top, `${name} top`).toBeGreaterThanOrEqual(0);
        expect(bottom - top, `${name} sichtbare Hoehe`).toBeGreaterThanOrEqual(1);
        expect(bottom, `${name} bottom`).toBeLessThanOrEqual(vh + 0.001);
      }
    }
  });
});

describe("render3d-entry-hud K2: Bind-Entry plant Kernzonen sichtbar", () => {
  const CASES = [[1280, 800], [640, 360], [1280, 720]] as const;

  it.each(CASES)("plant Strip, HP, XP, Level und Timer deckend (%ix%i)", (w, h) => {
    const vm = hudViewModelWithBoss(w, h, demoHudCoreState(95.4));
    const cache = fakeCache();
    const ops = planHudOverlay(vm, cache);
    expect(auditHudOps(ops, w, h)).toEqual([]);
    const zones = coreZones(w, h);
    for (const [name, zone] of Object.entries(zones)) {
      const area = ops.reduce((sum, op) => sum + opAreaInZone(op, zone), 0);
      expect(area, `${name} deckende Flaeche`).toBeGreaterThan(0);
    }
    // Semantik der Top-Zeile: Level-, Timer- und HP-Label als echte Texte.
    const texts = ops.filter((o) => o.kind === "text").map((o) => (o as { text: string }).text);
    expect(texts).toContain("HP");
    expect(texts.some((t) => /^LV \d+$/.test(t))).toBe(true);
    expect(texts.some((t) => /^\d\d:\d\d$/.test(t))).toBe(true);
    // HP-Rest > 0 und XP-Fuellung > 0 gezeichnet (nicht nur der Rahmen).
    const hpFill = ops.filter((o) => o.kind === "rect" && (o as { h: number }).h === 4
      && (o as { y: number }).y === vm.hp.fill.y);
    expect(hpFill.length).toBe(1);
    expect((hpFill[0] as { w: number }).w).toBeGreaterThan(0);
    expect(vm.xp.fill.fillW).toBeGreaterThan(0);
  });

  it("Level-up-Panel ueberlappt keine HUD-Kernzone (1280x800, 640x360, 1280x720)", () => {
    for (const [w, h] of CASES) {
      const fields = demoLevelupPanelFields(2, 0);
      expect(fields).not.toBeNull();
      const panel = levelupPanelViewModel(w, h, fields!);
      const zones = coreZones(w, h);
      for (const card of panel.cards) {
        for (const [name, zone] of Object.entries(zones)) {
          expect(overlaps(card.card, zone), `Karte ${card.index} vs ${name}`).toBe(false);
          expect(overlaps(card.slot, zone), `Slot ${card.index} vs ${name}`).toBe(false);
        }
      }
      for (const [name, zone] of Object.entries(zones)) {
        expect(overlaps(panel.frame, zone), `Panel-Rahmen vs ${name}`).toBe(false);
        expect(overlaps(panel.boxes.title, zone), `Titel vs ${name}`).toBe(false);
      }
    }
  });

  it("Boss-Banner ueberlappt keine HUD-Kernzone (active + announce/Countdown)", () => {
    for (const [w, h] of CASES) {
      const zones = coreZones(w, h);
      const phases = [demoHudCoreState(95.4, "active"), demoHudCoreState(95.4, "none")] as const;
      for (const state of phases) {
        const banner = bossBannerViewModel(w, state) as BossBannerViewModel | null;
        expect(banner).not.toBeNull();
        const boxes: [string, AnchorBox | null][] = [
          ["platte", banner!.plate],
          ["titel", banner!.title ? banner!.title.box : null],
          ["leiste", banner!.bar ? banner!.bar.box : null],
        ];
        for (const [label, box] of boxes) {
          if (!box) continue;
          for (const [name, zone] of Object.entries(zones)) {
            expect(overlaps(box, zone), `${label} (${state.bossPhase}) vs ${name} @${w}x${h}`).toBe(false);
          }
        }
      }
    }
  });
});
