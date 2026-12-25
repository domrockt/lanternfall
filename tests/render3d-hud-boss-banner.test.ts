/**
 * Lane m11-render3d-hud-boss-banner: Tests für Boss-Banner-Felder (K1),
 * Boss-Banner/HP-Leiste/Countdown im Overlay-Plan (K2) und die Format-/
 * Überlappungs-Abnahme (K3).
 *
 * Abnahme (Briefing):
 * - 3 Phasen × 3 Formate geplant, 0 Überlappungen mit XP-Leiste/Timer-Zonen,
 * - auditHudOps meldet 0 fraktionale Kanten,
 * - Legacy-Aufruf demoHudCoreState(t) bleibt op-identisch.
 */
import { describe, expect, it } from "vitest";
import {
  BOSS_BAR_Y,
  BOSS_BLOCK_GAP,
  BOSS_BLOCK_W,
  BOSS_COUNTDOWN_Y,
  BOSS_PLATE_Y,
  auditHudOps,
  bossBannerViewModel,
  bossCountdownSeconds,
  createHudTextCache,
  demoHudCoreState,
  GLYPH_ADVANCE,
  GLYPH_H,
  hudDisplaySize,
  hudViewModelWithBoss,
  planHudOverlay,
  type HudOp,
  type RasterTarget,
} from "../src/render3d/hud";
import type { HudViewModel } from "../src/ui/hud";
import { hudViewModel } from "../src/ui/hud";
import { hudAnchorBoxes, bossBarGeometry, bossNamePlateRect } from "../src/ui/hud-core";
import { C } from "../src/palette";

const W = 640;
const H = 360;

/** Zählender Fake-Rasterer (kein document nötig). */
function fakeCache() {
  let rasters = 0;
  const cache = createHudTextCache((_key, _color, text): RasterTarget => {
    rasters++;
    return { width: text.length * GLYPH_ADVANCE, height: GLYPH_H };
  });
  return { cache, count: () => rasters };
}

type Rect = { x: number; y: number; w: number; h: number };
function intersects(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

/** Bounding-Box einer Op (Text = Glyph-Advance × Glyph-Höhe, Icon = Zellquad). */
function opRect(op: HudOp): Rect | null {
  if (op.kind === "rect") return op;
  if (op.kind === "icon") return { x: op.x, y: op.y, w: op.w, h: op.h };
  return { x: op.x, y: op.y, w: op.text.length * GLYPH_ADVANCE, h: GLYPH_H };
}

/**
 * Die Boss-Ops eines Plans — ROBUST per Diff gegen den Kern-Plan (Reviewer-
 * Befund 1, keine Heuristik über Alpha/Farben): Boss-Ops sind genau die Ops,
 * die der Boss-Plan zusätzlich zum Kern-Plan (gleiches State, vm ohne boss)
 * enthält.
 */
function bossRects(ops: HudOp[], coreOps: HudOp[]): Rect[] {
  const coreKeys = new Set(coreOps.map((o) => JSON.stringify(o)));
  const out: Rect[] = [];
  for (const op of ops) {
    if (coreKeys.has(JSON.stringify(op))) continue;
    const r = opRect(op);
    if (r) out.push(r);
  }
  return out;
}

/** Kern-HUD-Zonen, mit denen KEINE Überlappung erlaubt ist (XP, HP, Timer, Icons). */
function coreHudZones(width: number): Rect[] {
  const boxes = hudAnchorBoxes(width, H, { iconCount: 4 });
  return [
    boxes.xp, boxes.hp, boxes.level, boxes.timer, boxes.kills,
    boxes.icons, boxes["evo-hint"],
  ];
}

const PHASES = ["none", "announce", "active"] as const;
const FORMATS = [
  { name: "640x360", width: 640, viewW: 640, viewH: 360 },
  { name: "780x360@3", width: 640, viewW: 780, viewH: 360 },
  { name: "1080p", width: 1280, viewW: 1920, viewH: 1080 },
] as const;

describe("m11-render3d-hud-boss-banner K1: Boss-Felder im HudStateSource-ViewModel", () => {
  it("demoHudCoreState(t) bleibt Legacy: keine Boss-Draw-Daten (op-identisch)", () => {
    const s = demoHudCoreState(95.4);
    expect(s.bossPhase).toBe("none");
    expect(s.nextBossIn_s).toBeUndefined();
    expect(s.bossName).toBeUndefined();
    expect(s.bossHpRatio).toBeUndefined();
    // Darüber hinaus: alter State-Shape intakt.
    expect(s.maxHp).toBe(270);
    expect(s.weapons).toHaveLength(2);
  });

  it("liefert Test-Daten für alle 3 Phasen, deterministisch", () => {
    for (const phase of PHASES) {
      const a = demoHudCoreState(120.5, phase);
      const b = demoHudCoreState(120.5, phase);
      expect(JSON.stringify(a)).toBe(JSON.stringify(b));
      expect(a.bossPhase).toBe(phase);
    }
    const none = demoHudCoreState(120.5, "none");
    expect(none.nextBossIn_s).toBe(180); // ceil(300 - 120.5 % 300) = ceil(179.5)
    const announce = demoHudCoreState(120.5, "announce");
    expect(announce.bossName).toBe("KAEL");
    expect(announce.nextBossIn_s).toBe(180);
    const active = demoHudCoreState(120.5, "active");
    expect(active.bossName).toBe("KAEL");
    expect(active.nextBossIn_s).toBeUndefined();
    expect(active.bossHpRatio).toBeGreaterThan(0);
    expect(active.bossHpRatio).toBeLessThan(1);
  });

  it("bossCountdownSeconds rundet ganzzahlig auf und clampt auf >= 0", () => {
    expect(bossCountdownSeconds(3.2)).toBe(4);
    expect(bossCountdownSeconds(0)).toBe(0);
    expect(bossCountdownSeconds(-5)).toBe(0);
    expect(bossCountdownSeconds(undefined)).toBe(0);
  });
});

describe("m11-render3d-hud-boss-banner K2: Boss-Banner + HP-Leiste + Countdown", () => {
  it("announce: Platte + Name (amber) + Countdown-Zeile, keine Bar", () => {
    const bvm = bossBannerViewModel(W, demoHudCoreState(120.5, "announce"));
    expect(bvm).not.toBeNull();
    const plate = bossNamePlateRect(W);
    expect(bvm!.plate).toEqual({ ...plate, y: BOSS_PLATE_Y });
    expect(bvm!.title!.text).toBe("KAEL");
    expect(bvm!.title!.colorIndex).toBe(C.amber);
    expect(bvm!.bar).toBeNull();
    expect(bvm!.blocks).toHaveLength(0);
    expect(bvm!.countdown!.text).toBe("EIN BOSS ERWACHT IN 180S");
    expect(bvm!.countdown!.y).toBe(BOSS_COUNTDOWN_Y);
  });

  it("active: Platte + Name + Bar (Stroke amber, Innen ink) + ganzzahlige Block-Glyphen", () => {
    const bvm = bossBannerViewModel(W, demoHudCoreState(120.5, "active"));
    expect(bvm).not.toBeNull();
    expect(bvm!.bar).not.toBeNull();
    const g = bossBarGeometry(W);
    expect(bvm!.bar!.box).toEqual({ x: g.left, y: BOSS_BAR_Y, w: g.barW, h: 12 });
    expect(bvm!.bar!.strokeIndex).toBe(C.amber);
    expect(bvm!.bar!.colorIndex).toBe(C.ink);
    expect(bvm!.blocks.length).toBeGreaterThan(0);
    const maxBlocks = Math.floor((g.fillW + BOSS_BLOCK_GAP) / (BOSS_BLOCK_W + BOSS_BLOCK_GAP));
    expect(bvm!.blocks.length).toBeLessThanOrEqual(maxBlocks);
    for (const b of bvm!.blocks) {
      expect(Number.isInteger(b.x)).toBe(true);
      expect(b.w).toBe(BOSS_BLOCK_W);
      expect(b.h).toBe(4);
      expect(b.x).toBeGreaterThanOrEqual(g.fillX);
      expect(b.x + b.w).toBeLessThanOrEqual(g.fillX + g.fillW);
    }
    // Blöcke sind lückenlos fortlaufend (Index i → fester Anker).
    expect(bvm!.blocks[0].x).toBe(g.fillX);
    expect(bvm!.countdown).toBeNull();
  });

  it("none: nur Countdown (BOSS IN nS), ohne Platte/Bar", () => {
    const bvm = bossBannerViewModel(W, demoHudCoreState(120.5, "none"));
    expect(bvm!.plate).toBeNull();
    expect(bvm!.title).toBeNull();
    expect(bvm!.bar).toBeNull();
    expect(bvm!.blocks).toHaveLength(0);
    expect(bvm!.countdown!.text).toBe("BOSS IN 180S");
  });

  it("ohne Boss-Felder (undefined) -> null; Phase none ohne Countdown-Feld -> null", () => {
    expect(bossBannerViewModel(W, undefined)).toBeNull();
    expect(bossBannerViewModel(W, { bossPhase: "none" })).toBeNull();
    // Countdown nie erfinden: announce ohne nextBossIn_s zeigt nur Banner.
    const bvm = bossBannerViewModel(W, { bossPhase: "announce", bossName: "KAEL" })!;
    expect(bvm.plate).not.toBeNull();
    expect(bvm.countdown).toBeNull();
  });

  it("planHudOverlay mit Boss: Banner-Texte im Plan, deterministisch; Legacy-Plan unverändert", () => {
    const { cache } = fakeCache();
    const vm = hudViewModelWithBoss(W, H, demoHudCoreState(120.5, "announce"));
    const ops = planHudOverlay(vm, cache);
    const texts = ops.filter((o) => o.kind === "text").map((o) => (o as { text: string }).text);
    expect(texts).toContain("KAEL");
    expect(texts).toContain("EIN BOSS ERWACHT IN 180S");
    expect(JSON.stringify(ops)).toBe(JSON.stringify(planHudOverlay(vm, cache)));
    // Legacy (kein vm.boss, kein 3. Arg): op-identisch zum Kern-Plan.
    const legacy = hudViewModelWithBoss(W, H, demoHudCoreState(120.5));
    expect(legacy.boss).toBeNull();
    const legacyCore = { ...legacy, boss: undefined } as unknown as HudViewModel;
    expect(JSON.stringify(planHudOverlay(legacy, cache)))
      .toBe(JSON.stringify(planHudOverlay(legacyCore, cache)));
  });

  it("aktive HP-Füllung quantisiert auf Blockanzahl (keine fraktionale Kante)", () => {
    const g = bossBarGeometry(W);
    const maxBlocks = Math.floor((g.fillW + BOSS_BLOCK_GAP) / (BOSS_BLOCK_W + BOSS_BLOCK_GAP));
    for (const ratio of [0, 0.13, 0.5, 0.999, 1]) {
      const bvm = bossBannerViewModel(W, { bossPhase: "active", bossName: "KAEL", bossHpRatio: ratio });
      const expected = Math.round(ratio * maxBlocks);
      expect(bvm!.blocks).toHaveLength(Math.max(0, expected));
    }
  });
});

describe("m11-render3d-hud-boss-banner K3: 3 Phasen × 3 Formate — crisp + 0 Überlappung", () => {
  it("auditHudOps ist leer für alle 9 Kombinationen (0 fraktionale Kanten)", () => {
    const { cache } = fakeCache();
    for (const phase of PHASES) {
      for (const fmt of FORMATS) {
        const vm = hudViewModelWithBoss(fmt.width, H, demoHudCoreState(120.5, phase));
        const ops = planHudOverlay(vm, cache);
        expect(auditHudOps(ops, fmt.width, H)).toEqual([]);
      }
    }
  });

  it("0 Überlappungen der Boss-Ops mit XP/HP/Timer/Icon/Evo-Zonen (alle 9 Kombinationen)", () => {
    const { cache } = fakeCache();
    let checked = 0;
    for (const phase of PHASES) {
      for (const fmt of FORMATS) {
        const state = demoHudCoreState(120.5, phase);
        const vm = hudViewModelWithBoss(fmt.width, H, state);
        const ops = planHudOverlay(vm, cache);
        // Kern-Plan = gleiche Zeit ohne Boss-Felder (robuste Boss-Op-Differenz).
        const coreOps = planHudOverlay(hudViewModel(fmt.width, H, demoHudCoreState(120.5)), cache);
        const boss = bossRects(ops, coreOps);
        expect(boss.length).toBeGreaterThan(0);
        for (const b of boss) {
          for (const z of coreHudZones(fmt.width)) {
            expect(intersects(b, z)).toBe(false);
          }
        }
        checked++;
      }
    }
    expect(checked).toBe(9);
  });

  it("Safe-Area-Vertrag: 3D-HUD rendert safe=undefined (main.ts-Verkabelung) — Seit-/Boden-Insets verschieben keine Zone in den Banner", () => {
    const { cache } = fakeCache();
    // Laufzeit-Vertrag der Bind-Lane: hudViewModel wird ohne safe gerufen.
    // Seit-/Boden-Insets (top=0) dürfen den 0-Überlappungs-AC nicht brechen.
    const safeSideBottom = { left: 12, right: 12, bottom: 8, top: 0 };
    for (const phase of PHASES) {
      const state = demoHudCoreState(120.5, phase);
      const vm = hudViewModelWithBoss(W, H, state, safeSideBottom);
      const ops = planHudOverlay(vm, cache);
      const coreOps = planHudOverlay(
        hudViewModel(W, H, demoHudCoreState(120.5), safeSideBottom), cache);
      const boss = bossRects(ops, coreOps);
      for (const b of boss) {
        for (const z of coreHudZones(W)) {
          expect(intersects(b, z)).toBe(false);
        }
      }
    }
    // Banner selbst ist safe-blind (bossBarGeometry/bossNamePlateRect sind
    // hud-core-API ohne safe): Platte bleibt bei y=30 — dokumentierter offener
    // Punkt für die BossMirror-Verkabelung (top-Inset > 0 muss dann im
    // ViewModel berücksichtigt werden), siehe docs/lanes/m11-render3d-hud-boss-banner.md.
    const vmTop = hudViewModelWithBoss(W, H, demoHudCoreState(120.5, "announce"), { top: 4 });
    expect(vmTop.boss?.plate?.y).toBe(BOSS_PLATE_Y);
  });

  it("Display-Skalierung der 3 Formate ist ganzzahlig (pixel-crisp via hudDisplayScale)", () => {
    for (const fmt of FORMATS) {
      const { w, h, scale } = hudDisplaySize(fmt.viewW, fmt.viewH, fmt.width, H);
      expect(Number.isInteger(scale)).toBe(true);
      expect(scale).toBeGreaterThanOrEqual(1);
      expect(w).toBe(fmt.width * scale);
      expect(h).toBe(H * scale);
    }
    // Referenz 1:1; 1080p hochskaliert ganzzahlig (640×360 → ×3).
    expect(hudDisplaySize(640, 360, 640, 360).scale).toBe(1);
    expect(hudDisplaySize(780, 360, 640, 360).scale).toBe(1);
    expect(hudDisplaySize(1920, 1080, 640, 360).scale).toBe(3);
  });

  it("Boss-Anker liegen in den hud-core-Zonen (AE zu bestehenden HUD-Elementen)", () => {
    for (const phase of ["announce", "active"] as const) {
      const bvm = bossBannerViewModel(W, demoHudCoreState(120.5, phase))!;
      const g = bossBarGeometry(W);
      const plate = { ...bossNamePlateRect(W), y: BOSS_PLATE_Y };
      expect(bvm.plate).toEqual(plate);
      if (bvm.title) {
        expect(bvm.title.y).toBeGreaterThanOrEqual(plate.y);
        expect(bvm.title.y + GLYPH_H).toBeLessThanOrEqual(plate.y + plate.h);
      }
      if (bvm.bar) {
        expect(bvm.bar.box).toEqual({ x: g.left, y: BOSS_BAR_Y, w: g.barW, h: 12 });
      }
    }
  });
});
