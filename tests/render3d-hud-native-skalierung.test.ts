/**
 * Lane m11-render3d-hud-native-skalierung — K3: Pins für die HUD-Inhalts-
 * skalierung im nativen v2-Frame.
 *
 * K1-Befund (Probe scripts/m11-hud-native-probe.mjs): die HUD-Zonen sind im
 * nativen Frame (2560×1600, ?res=native = Gerät-Standard Redmi Pad) exakt
 * Faktor 2 unterproportional — hud-core-Anker haben fixe 640er-Basis-Pixel-
 * größen (Boss-Leiste 236 px = 9,2 % Framebreite statt 18,4 % in der
 * 1280-Referenz der hud-gesamt-abnahme; Band-Regel >= 15 % verletzt).
 *
 * K2-Fix: hudContentScaleStep (rein) leitet die ganzzahlige Inhalts-Stufe k
 * aus dem Backing ab; hudViewModelWithBoss rechnet das VM auf der verkleinerten
 * Inhaltsauflösung, createHudOverlay.draw rastert k-fach hochskaliert (Nearest).
 * Erhalt-Pflicht: alle Frames <= 1280-Referenz (640/780/960/1280/1920) sind
 * BITGLEICH zum Stand vor der Lane.
 */
import { describe, expect, it } from "vitest";
import {
  HUD_CONTENT_REF_H,
  HUD_CONTENT_REF_W,
  bossBannerViewModel,
  demoHudCoreState,
  hudContentScaleStep,
  hudViewModelWithBoss,
  levelupPanelViewModel,
  demoLevelupPanelFields,
  planHudOverlay,
  auditHudOps,
  createHudTextCache,
  type HudViewModelWithBoss,
} from "../src/render3d/hud";
import { hudViewModel } from "../src/ui/hud";
import { bossBarGeometry, bossNamePlateRect } from "../src/ui/hud-core";

/** Legacy-Formel (Stand vor der Lane) für Bitgleichheit-Pins. */
const legacyVm = (width: number, height: number, state: Parameters<typeof hudViewModelWithBoss>[2]) =>
  ({ ...hudViewModel(width, height, state), boss: bossBannerViewModel(width, state) });

describe("hudContentScaleStep (Kern-Stufenfunktion)", () => {
  it("nativer Gerät-Frame 2560×1600 → Stufe 2 (Vorgabe: Faktor ~2–3x relevant)", () => {
    expect(hudContentScaleStep(2560, 1600)).toBe(2);
  });
  it("größere Frames → ganzzahlige Stufen 3/4", () => {
    expect(hudContentScaleStep(3840, 2160)).toBe(3);
    expect(hudContentScaleStep(5120, 3200)).toBe(4);
  });
  it("Frames <= 1280-Referenz → Stufe 1 (bitgleich-Pfade)", () => {
    expect(hudContentScaleStep(1280, 720)).toBe(1);
    expect(hudContentScaleStep(1280, 800)).toBe(1);
    expect(hudContentScaleStep(1920, 1200)).toBe(1);
    expect(hudContentScaleStep(960, 540)).toBe(1);
    expect(hudContentScaleStep(640, 360)).toBe(1);
  });
  it("floor-Regel: knapp unter der Schwelle bleibt Stufe 1 (füllt nie mehr als das Backing)", () => {
    expect(hudContentScaleStep(2559, 1600)).toBe(1);
    expect(hudContentScaleStep(2560, 719)).toBe(1);
    expect(hudContentScaleStep(3839, 2160)).toBe(2);
  });
  it("Inhaltsauflösung = floor(Backing/k) bleibt >= Referenz (kein Überlauf)", () => {
    for (const [w, h] of [[2560, 1600], [3840, 2160], [5120, 3200]] as const) {
      const k = hudContentScaleStep(w, h);
      expect(Math.floor(w / k) * k).toBeLessThanOrEqual(w);
      expect(Math.floor(h / k) * k).toBeLessThanOrEqual(h);
      expect(Math.floor(w / k)).toBeGreaterThanOrEqual(HUD_CONTENT_REF_W);
      expect(Math.floor(h / k)).toBeGreaterThanOrEqual(HUD_CONTENT_REF_H);
    }
  });
});

describe("hudViewModelWithBoss auf der Inhaltsauflösung (K2-Fix)", () => {
  const state = demoHudCoreState(130, "active");

  it("2560×1600 → VM gegen 1280×800: Boss-Leiste 236 px Design = 472 px Backing = 18,4 % Framebreite (Band-1 >= 15 %)", () => {
    const vm = hudViewModelWithBoss(2560, 1600, state);
    expect(vm.strip.w).toBe(1280);
    const barW = bossBarGeometry(1280).barW;
    expect(barW).toBe(236); // 640er-Cap unverändert (SSOT hud-core, nur gelesen)
    const backingPx = barW * hudContentScaleStep(2560, 1600);
    expect(backingPx).toBe(472);
    expect((backingPx / 2560) * 100).toBeGreaterThanOrEqual(15);
  });

  it("2560×1600 → Boss-Banner-Geometrie an der Inhaltsauflösung (y-Anker unverändert)", () => {
    const vm = hudViewModelWithBoss(2560, 1600, state);
    expect(vm.boss?.phase).toBe("active");
    expect(vm.boss?.bar).toEqual({
      box: { x: bossBarGeometry(1280).left, y: 44, w: 236, h: 12 },
      strokeIndex: expect.any(Number),
      colorIndex: expect.any(Number),
    });
    expect(vm.boss?.plate).toEqual({
      ...bossNamePlateRect(1280), y: 30, h: 12,
    });
  });

  it("Level-up-Panel an der Inhaltsauflösung: Frame 544 px Design = 42,5 % Framebreite (Referenz-Proportion)", () => {
    const fields = demoLevelupPanelFields(2, 0)!;
    const vm = levelupPanelViewModel(1280, 800, fields);
    expect(vm.frame.w).toBe(544);
    expect((544 * 2 / 2560) * 100).toBeCloseTo(42.5, 1);
  });

  it("hPct-Differenz des Level-up-Frames = Aspekt-Quotient (16:9-Ref vs 16:10-nativ), kein Skalierungs-Befund", () => {
    // Nachher-Probe (K2): levelup-frame hPct 27,5 % nativ vs 30,6 % Ref.
    // Das Verhältnis ist EXAKT der Aspekt-Quotient 2·720/1600 = 0,9 — die
    // restliche Differenz stammt aus dem Frame-Verhältnis (Referenz 16:9,
    // nativ 16:10) bei fixer 270er-Band-Höhe, nicht aus der Skalierung
    // (wPct ist mit 42,5 % = Referenz identisch, px exakt 2×: 1088×440).
    const natPct = (220 * 2 / 1600) * 100;
    const refPct = (220 / 720) * 100;
    expect(natPct).toBeCloseTo(27.5, 1);
    expect(refPct).toBeCloseTo(30.6, 1);
    expect(natPct / refPct).toBeCloseTo((2 * 720) / 1600, 6);
  });
});

describe("Erhalt-Pflicht: Frames <= Referenz sind BITGLEICH (Stand vor der Lane)", () => {
  const cases: [string, number, number][] = [
    ["640×360 (v1-Basis)", 640, 360],
    ["960×540 (hud-gesamt-Format)", 960, 540],
    ["1280×720 (hud-gesamt-Referenz)", 1280, 720],
    ["1280×800 (res=50)", 1280, 800],
    ["1920×1200 (res=75)", 1920, 1200],
  ];
  for (const [name, w, h] of cases) {
    it(`${name}: VM bitgleich`, () => {
      const state = demoHudCoreState(120.5, "announce");
      const vm: HudViewModelWithBoss = hudViewModelWithBoss(w, h, state);
      expect(vm).toEqual(legacyVm(w, h, state));
    });
  }

  it("1280×720: Ops bitgleich (vollständiger Plan inkl. Boss + Panel)", () => {
    const cache = createHudTextCache(() => null);
    const state = demoHudCoreState(130, "active");
    const vm = hudViewModelWithBoss(1280, 720, state);
    const panel = levelupPanelViewModel(1280, 720, demoLevelupPanelFields(2, 0)!);
    expect(planHudOverlay(vm, cache, vm.boss, panel))
      .toEqual(planHudOverlay(legacyVm(1280, 720, state), cache, legacyVm(1280, 720, state).boss, panel));
  });
});

describe("Crisp-Regel im nativen Frame (0 fraktionale Kanten, 0 Mixel)", () => {
  it("Plan an der Inhaltsauflösung 1280×800: auditHudOps leer, k-fache Backing-Boxen ganzzahlig", () => {
    const cache = createHudTextCache(() => null);
    for (const phase of ["none", "announce", "active"] as const) {
      const vm = hudViewModelWithBoss(2560, 1600, demoHudCoreState(130, phase));
      const panel = levelupPanelViewModel(1280, 800, demoLevelupPanelFields(2, 0)!);
      const ops = planHudOverlay(vm, cache, vm.boss, panel);
      expect(auditHudOps(ops, 1280, 800), `phase ${phase}`).toEqual([]);
      const k = 2;
      for (const op of ops) {
        const boxes = op.kind === "rect" || op.kind === "icon"
          ? [[op.x, op.y, op.w, op.h]]
          : op.kind === "textScaled"
            ? [[op.x, op.y, op.text.length * 6 * op.scale, 7 * op.scale]]
            : [[op.x, op.y, op.text.length * 6, 7]];
        for (const [x, y, w, h] of boxes) {
          expect(Number.isInteger(x * k), `x*k ${x}*${k}`).toBe(true);
          expect(Number.isInteger(y * k), `y*k ${y}*${k}`).toBe(true);
          expect(Number.isInteger(w * k), `w*k ${w}*${k}`).toBe(true);
          expect(Number.isInteger(h * k), `h*k ${h}*${k}`).toBe(true);
          expect(x * k + w * k).toBeLessThanOrEqual(2560);
          expect(y * k + h * k).toBeLessThanOrEqual(1600);
        }
      }
    }
  });
});
