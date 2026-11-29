import { describe, expect, it, vi } from "vitest";
// UI.ts (Spiegel-SSOT bis zum Merge) ist eine Phaser-Szene; Phaser neutral
// mocken wie tests/hud-anchor.test.ts — nur fuer den Konstanz-Vergleich.
vi.mock("phaser", () => {
  class Scene { constructor(_key?: string) { /* Stub */ } }
  class Container { constructor(_scene?: unknown, _x?: number, _y?: number) { /* Stub */ } }
  return { default: { Scene, GameObjects: { Container } } };
});
import {
  BANNER_FADE_IN_MS,
  BANNER_FADE_OUT_MS,
  BANNER_HOLD_MS,
  BANNER_TOTAL_MS,
  bannerForEvent,
  bannerFrame,
  bossBarGeometry,
  bossFillWidth,
  bossNamePlateRect,
  crispFillWidth,
  HUD_EVO_HINT_X,
  HUD_HP_FILL_W,
  HUD_HP_W,
  HUD_ICON_PITCH,
  HUD_ICONS_X,
  HUD_MARGIN_X,
  HUD_MAX_ICONS,
  HUD_TOP_Y,
  type AnchorBox,
  hudAnchorBoxes,
  hudIconSlots,
  hudTopLineTexts,
  resolveScale,
} from "../src/ui/hud-core";

/**
 * m11-ui-hud-core K3: Anker je Referenzformat gegen die M10-Display-Tabelle
 * (docs/lanes/m8-display.md; Safe-Area-Rand = HUD-Konvention der 640x360-
 * Referenz: links/rechts 5 px, oben 1 px, unten 7 px Spielpixel), Banner-
 * Timings, Edge-Cases leerer Slots. 960x540 ist das v2 HD-2D "hoch"-Format
 * (render3d verify-3d, docs/lanes/m11-proto-spike.md).
 */
const FORMATS = [
  { name: "640x360-ref", width: 640, height: 360 },
  { name: "780x360@3", width: 780, height: 360 },
  { name: "960x540 (v2 hoch)", width: 960, height: 540 },
];
const SAFE = { left: 5, right: 5, top: 1, bottom: 7 };

const intersects = (a: AnchorBox, b: AnchorBox): boolean =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
/** Icon-Reihe + ihr Hintergrund sind eine Verschachtelungs-Gruppe. */
const group = (name: string): string =>
  name === "iconrow-bg" || name === "icons" ? "iconrow" : name;

describe("m11-ui-hud-core K3: Anker je Referenzformat", () => {
  for (const f of FORMATS) {
    it(`${f.name}: alle Anker-Boxen im Safe-Area-Rand, kollisionsfrei, ganzzahlig`, () => {
      const boxes = hudAnchorBoxes(f.width, f.height);
      for (const [name, box] of Object.entries(boxes)) {
        expect(Number.isInteger(box.x), `${name}.x ganzzahlig`).toBe(true);
        expect(Number.isInteger(box.y), `${name}.y ganzzahlig`).toBe(true);
        expect(Number.isInteger(box.w), `${name}.w ganzzahlig`).toBe(true);
        expect(Number.isInteger(box.h), `${name}.h ganzzahlig`).toBe(true);
        expect(box.x, `${name} linker Safe-Rand`).toBeGreaterThanOrEqual(SAFE.left);
        expect(box.y, `${name} oberer Safe-Rand`).toBeGreaterThanOrEqual(SAFE.top);
        expect(box.x + box.w, `${name} rechter Safe-Rand`).toBeLessThanOrEqual(f.width - SAFE.right);
      }
      // Kollisionen zwischen den Bloecken (Icon-Reihe als eine Gruppe).
      const names = Object.keys(boxes);
      for (let i = 0; i < names.length; i++) {
        for (let j = i + 1; j < names.length; j++) {
          if (group(names[i]) === group(names[j])) continue;
          expect(intersects(boxes[names[i]], boxes[names[j]]),
            `${names[i]} vs ${names[j]}`).toBe(false);
        }
      }
    });

    it(`${f.name}: Boss-Leisten-Geometrie ganzzahlig, Platte schliesst an die Leiste`, () => {
      const g = bossBarGeometry(f.width);
      expect(g.barW).toBe(Math.round(Math.min(236, Math.max(1, f.width - 48))));
      expect(g.left).toBe(Math.round(f.width / 2 - g.barW / 2));
      expect(g.fillX).toBe(g.left + 4);
      expect(g.fillW).toBe(g.barW - 8);
      expect(g.segXs).toHaveLength(8);
      for (const x of [...g.segXs, ...g.capXs]) expect(Number.isInteger(x)).toBe(true);
      const plate = bossNamePlateRect(f.width);
      expect(plate).toEqual({ x: g.left, y: 28, w: g.barW, h: 12 });
      expect(g.fillW).toBeLessThanOrEqual(g.barW);
      expect(g.capXs[1] + 5).toBeLessThanOrEqual(f.width - SAFE.right);
    });
  }

  it("640x360-Referenz: Golden Values der Messung (AE = 0, m10-hud-anchor-baseline)", () => {
    const boxes = hudAnchorBoxes(640, 360);
    expect(boxes.level).toEqual({ x: HUD_MARGIN_X, y: HUD_TOP_Y, w: 30, h: 7 });
    expect(boxes.timer.x + boxes.timer.w / 2).toBe(640 / 2);
    expect(boxes.kills.x + boxes.kills.w).toBe(640 - SAFE.right);
    expect(boxes.xp).toEqual({ x: 5, y: 8, w: 630, h: 4 });
    expect(boxes.hp).toEqual({ x: 5, y: 15, w: HUD_HP_W, h: 9 });
    expect(boxes.icons).toEqual({ x: HUD_ICONS_X, y: 15, w: (HUD_MAX_ICONS - 1) * HUD_ICON_PITCH + 16, h: 16 });
    expect(boxes["iconrow-bg"]).toEqual({ x: HUD_ICONS_X - 8, y: 13, w: 8 + HUD_MAX_ICONS * HUD_ICON_PITCH, h: 19 });
    expect(boxes["evo-hint"].x).toBe(HUD_EVO_HINT_X);
  });

  it("960x540 (v2): gleiche Konvention, XP-Leiste folgt der Breite", () => {
    const boxes = hudAnchorBoxes(960, 540);
    expect(boxes.xp.w).toBe(960 - 10);
    expect(boxes.timer.x + boxes.timer.w / 2).toBe(480);
    expect(boxes.icons.x).toBe(HUD_ICONS_X);
  });

  it("Konstanz gegen die UI.ts-Spiegelwerte (unveraendert uebernehmbar)", async () => {
    const ui = await import("../src/scenes/UI");
    expect(HUD_MARGIN_X).toBe(ui.HUD_MARGIN_X);
    expect(HUD_TOP_Y).toBe(ui.HUD_TOP_Y);
    expect(HUD_HP_W).toBe(ui.HUD_HP_W);
    expect(HUD_ICONS_X).toBe(ui.HUD_ICONS_X);
    expect(HUD_ICON_PITCH).toBe(ui.HUD_ICON_PITCH);
    expect(HUD_MAX_ICONS).toBe(ui.HUD_MAX_ICONS);
    expect(HUD_EVO_HINT_X).toBe(ui.HUD_EVO_HINT_X);
    expect(HUD_HP_FILL_W).toBe(ui.HUD_HP_FILL_W);
    expect(BANNER_FADE_IN_MS).toBe(ui.BANNER_FADE_IN_MS);
    expect(BANNER_HOLD_MS).toBe(ui.BANNER_HOLD_MS);
    expect(BANNER_FADE_OUT_MS).toBe(ui.BANNER_FADE_OUT_MS);
    for (const f of FORMATS) {
      expect(hudAnchorBoxes(f.width, f.height)).toEqual(ui.hudAnchorBoxes(f.width, f.height));
      expect(bossBarGeometry(f.width)).toEqual(ui.bossBarGeometry(f.width));
    }
    expect(crispFillWidth(630, 0.5)).toBe(ui.crispFillWidth(630, 0.5));
    expect(bossNamePlateRect(640)).toEqual(ui.bossNamePlateRect(640));
  });
});

describe("m11-ui-hud-core K3: Banner-Timings (Dom 4b)", () => {
  it("Kette: Fade-In 120 ms (Quad.Out) -> Hold 2400 ms -> Fade-Out 380 ms -> unsichtbar", () => {
    expect(BANNER_TOTAL_MS).toBe(BANNER_FADE_IN_MS + BANNER_HOLD_MS + BANNER_FADE_OUT_MS); // 2900
    expect(bannerFrame(-1)).toEqual({ alpha: 0, y: -6, visible: false });
    expect(bannerFrame(0).alpha).toBe(0);
    const half = bannerFrame(60);
    expect(half.alpha).toBeCloseTo(0.75, 5); // Quad.Out: 1-(1-0.5)^2
    expect(half.y).toBeCloseTo(-1.5, 5);
    expect(bannerFrame(BANNER_FADE_IN_MS)).toEqual({ alpha: 1, y: 0, visible: true });
    expect(bannerFrame(BANNER_FADE_IN_MS + BANNER_HOLD_MS - 1).alpha).toBe(1);
    const outHalf = bannerFrame(BANNER_FADE_IN_MS + BANNER_HOLD_MS + 190);
    expect(outHalf.alpha).toBeCloseTo(0.5, 5);
    expect(outHalf.y).toBeCloseTo(-3, 5);
    expect(bannerFrame(BANNER_TOTAL_MS - 1).visible).toBe(true);
    expect(bannerFrame(BANNER_TOTAL_MS)).toEqual({ alpha: 0, y: -6, visible: false });
    expect(bannerFrame(10_000)).toEqual({ alpha: 0, y: -6, visible: false });
  });

  it("Ereignis -> Texte 1:1 aus UI.ts (K1.4)", () => {
    expect(bannerForEvent({ kind: "bossSpawn", name: "wolf" })).toEqual(
      { title: "WOLF", sub: "EIN BOSS ERWACHT", colorName: "amber" });
    expect(bannerForEvent({ kind: "bossSpawn", index: 5 })).toEqual(
      { title: "DER HOHE KÖNIG", sub: "3 PHASEN - SIEG BEI SEINEM TOD", colorName: "amber" });
    expect(bannerForEvent({ kind: "bossDefeated", name: "wolf" })).toEqual(
      { title: "WOLF BESIEGT", sub: "EINE TRUHE ERSCHEINT", colorName: "amber" });
    expect(bannerForEvent({ kind: "evolution", name: "phoenix" })).toEqual(
      { title: "EVOLUTION", sub: "PHOENIX", colorName: "lantern" });
    expect(bannerForEvent({ kind: "bossPhase", index: 5, phase: 3 })).toEqual(
      { title: "PHASE 3", sub: "DER KÖNIG BRENNT", colorName: "amber" });
    expect(bannerForEvent({ kind: "bossPhase", index: 5, phase: 2 })).toEqual(
      { title: "PHASE 2", sub: "NEUE ANGRIFFE", colorName: "amber" });
    expect(bannerForEvent({ kind: "bossPhase", index: 2, phase: 2 })).toBeNull();
    expect(bannerForEvent({ kind: "dawn" })).toEqual(
      { title: "MORGENDÄMMERUNG", sub: "DU HAST ÜBERLEBT", colorName: "lantern" });
  });
});

describe("m11-ui-hud-core K3: Slots/Texte/Edge-Cases", () => {
  it("leerer Build: 0 Slots, Icon-Reihe mit Breite 0", () => {
    expect(hudIconSlots({ weapons: [], passives: [] })).toEqual([]);
    const boxes = hudAnchorBoxes(640, 360, { iconCount: 0 });
    expect(boxes.icons.w).toBe(0);
    expect(boxes["iconrow-bg"].w).toBe(0);
  });

  it("Icon-Reihenfolge: Waffen (Evolutions-Erkennung) vor Passives, max. 12", () => {
    const slots = hudIconSlots({
      weapons: [
        { id: "phoenix", level: 8 },   // Evolution
        { id: "ember", level: 3 },
        { id: "frost", level: 2 },
      ],
      passives: [
        { id: "boots", level: 2 },
        { id: "lantern", level: 4 },
      ],
    });
    expect(slots.map((s) => `${s.kind}:${s.id}`)).toEqual(
      ["evolution:phoenix", "weapon:ember", "weapon:frost", "passive:boots", "passive:lantern"]);
    expect(slots[0].textureKey).toBe("icon_evo_phoenix");
    expect(slots[1].textureKey).toBe("icon_weapon_ember");
    expect(slots[3].textureKey).toBe("icon_passive_boots");
    expect(slots.every((s) => s.cooldownRatio === 1)).toBe(true);
    // 13 Einträge -> Stutzung auf HUD_MAX_ICONS; Reihenfolge bleibt stabil.
    const many = hudIconSlots({
      weapons: Array.from({ length: 7 }, (_, i) => ({ id: `w${i}`, level: 1 })),
      passives: Array.from({ length: 6 }, (_, i) => ({ id: `p${i}`, level: 1 })),
    });
    expect(many).toHaveLength(HUD_MAX_ICONS);
    expect(many[0].id).toBe("w0");
    expect(many[11].id).toBe("p4");
  });

  it("Cooldown-Datenfeld: 0..1 wird durchgereicht (v1-Adapter ignoriert es)", () => {
    const slots = hudIconSlots({
      weapons: [{ id: "ember", level: 3, cooldownRatio: 0.4 }],
      passives: [],
    });
    expect(slots[0].cooldownRatio).toBe(0.4);
  });

  it("Top-Zeilen: Format LV/MM:SS/KILL, negative Zeit geclampt", () => {
    expect(hudTopLineTexts({ time: 125, level: 7, kills: 4212 })).toEqual(
      { level: "LV 7", timer: "02:05", kills: "KILL 4212" });
    expect(hudTopLineTexts({ time: -5, level: 1, kills: 0 }).timer).toBe("00:00");
    expect(hudTopLineTexts({ time: 0, level: 1, kills: 0 })).toEqual(
      { level: "LV 1", timer: "00:00", kills: "KILL 0" });
  });

  it("crispFillWidth/bossFillWidth: ganzzahlig, geclampt", () => {
    expect(crispFillWidth(630, 0)).toBe(0);
    expect(crispFillWidth(630, 1)).toBe(630);
    expect(crispFillWidth(630, -0.2)).toBe(0);
    expect(crispFillWidth(630, 1.5)).toBe(630);
    expect(crispFillWidth(82.5, 0.5)).toBe(41);
    // Boss: 0.001-Floor wie refreshBoss (verhindert NaN/negativ); rundet
    // dennoch auf 0 px — identisch zum UI.ts setScale(crispFillWidth(...)).
    expect(bossFillWidth(640, 0)).toBe(0);
    expect(bossFillWidth(640, 1)).toBe(228);
  });

  it("resolveScale (gelesen aus src/audio/options): AUTO passt, feste Stufe wird begrenzt", () => {
    expect(resolveScale(0, 1920, 1080, 640, 360)).toBe(3);
    expect(resolveScale(2, 1920, 1080, 640, 360)).toBe(2);
    expect(resolveScale(9, 640, 360, 640, 360)).toBe(1);
    expect(resolveScale(0, 780, 360, 640, 360)).toBe(1);
  });
});

describe("m11-ui-hud-core K4: Adapter src/ui/hud.ts", async () => {
  const { hudViewModel, bossViewModel, bannerViewModel } = await import("../src/ui/hud");
  const { C, PAL } = await import("../src/palette");
  const baseState = {
    time: 125, level: 7, kills: 4212, xpRatio: 0.5, hp: 90, maxHp: 100,
    weapons: [{ id: "phoenix", level: 8 }, { id: "ember", level: 3 }],
    passives: [{ id: "boots", level: 2 }],
    evolutionReady: [{ name: "phoenix" }, { name: "gewittersiegel" }],
  };

  it("HUD-ViewModel: Palette-Indizes, Fuellbreiten ganzzahlig, Evo-Hinweis", () => {
    const vm = hudViewModel(640, 360, baseState);
    expect(vm.strip).toEqual({ x: 0, y: 0, w: 640, h: 12, colorIndex: C.nightDeep, alpha: 0.82 });
    expect(vm.top.level.text).toBe("LV 7");
    expect(vm.top.timer.text).toBe("02:05");
    expect(vm.top.kills.colorIndex).toBe(C.bone);
    expect(vm.xp.fill.fillW).toBe(Math.round(0.5 * 628));
    expect(vm.xp.fill.colorIndex).toBe(C.amber);
    expect(vm.hp.fill.fillW).toBe(Math.round(0.9 * 82));
    expect(vm.hp.fill.colorIndex).toBe(C.crimson);
    expect(vm.hp.label).toEqual({ x: 9, y: 16 });
    expect(vm.slots.map((s) => s.id)).toEqual(["phoenix", "ember", "boots"]);
    expect(vm.iconRow.icons.w).toBe(2 * 17 + 16);
    expect(vm.evoHint.lines).toEqual(["EVOLUTION BEREIT (2)", "U.A. PHOENIX"]);
    // HP-Schwellen im ViewModel: 0.5 -> amber, 0.2 -> hotRed.
    expect(hudViewModel(640, 360, { ...baseState, hp: 50 }).hp.fill.colorIndex).toBe(C.amber);
    expect(hudViewModel(640, 360, { ...baseState, hp: 20 }).hp.fill.colorIndex).toBe(C.hotRed);
  });

  it("Boss-ViewModel: Platte/Leiste/Fill, Phase ab 2, null ohne Boss", () => {
    expect(bossViewModel(640, null)).toBeNull();
    const vm = bossViewModel(640, { name: "wolf", phase: 2, ratio: 0.5, color: 26 });
    expect(vm!.plate).toEqual({ box: { x: 202, y: 28, w: 236, h: 12 }, alpha: 0.95, colorIndex: C.ink });
    expect(vm!.bar).toEqual({ box: { x: 202, y: 40, w: 236, h: 12 }, colorIndex: C.ink, strokeIndex: C.amber });
    expect(vm!.fill.fillW).toBe(Math.round(0.5 * 228));
    expect(vm!.fill.colorIndex).toBe(26);
    expect(vm!.name).toEqual({ text: "WOLF", x: 320, y: 33, colorIndex: C.amber });
    expect(vm!.phase.text).toBe("PHASE 2");
    expect(vm!.segments).toHaveLength(8);
    const phase1 = bossViewModel(640, { name: "wolf", phase: 1, ratio: 1, color: 999 });
    expect(phase1!.phase.text).toBe("");
    expect(phase1!.fill.colorIndex).toBe(C.crimson); // ungueltiger Index -> crimson
  });

  it("Banner-ViewModel: Texte + Palette + Frame-Kette, rect vom Aufrufer", () => {
    const rect = { x: 170, y: 52, w: 300, h: 48 };
    const vm = bannerViewModel({ kind: "evolution", name: "phoenix" }, 60, rect);
    expect(vm!.title).toBe("EVOLUTION");
    expect(vm!.colorIndex).toBe(C.lantern);
    expect(vm!.titleY).toBe(68);
    expect(vm!.subY).toBe(82);
    expect(vm!.frame.alpha).toBeCloseTo(0.75, 5);
    expect(bannerViewModel({ kind: "bossPhase", index: 2, phase: 2 }, 0, rect)).toBeNull();
    expect(PAL[C.amber]).toBe(0xffb84d);
  });
});
