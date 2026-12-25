/**
 * m11-render3d-hud-bind K4: Tests für den HUD-Overlay-Adapter
 * (src/render3d/hud.ts).
 *
 * Geprüft (Briefing K4):
 * 1. ViewModel -> Overlay-Zustand (Ops) deterministisch,
 * 2. Anker-Rechtecke identisch mit den hud-core-Konstanten,
 * 3. kein Glyph-Rebuild bei stehendem HUD (Raster-Zähler konstant),
 *    Re-Render nur bei geändertem Text,
 * 4. crisp: alle Ops ganzzahlig, nichts außerhalb (auditHudOps leer).
 */
import { describe, expect, it } from "vitest";
import {
  auditHudOps,
  createHudTextCache,
  demoHudCoreState,
  GLYPH_ADVANCE,
  GLYPH_H,
  hudDisplaySize,
  planHudOverlay,
  textDrawX,
  type HudOp,
  type RasterTarget,
} from "../src/render3d/hud";
import { hudViewModel } from "../src/ui/hud";
import { hudAnchorBoxes } from "../src/ui/hud-core";
import { C } from "../src/palette";

const W = 640;
const H = 360;

/** Zwei Frames mit leicht unterschiedlicher Zeit (Timer/HP/XP laufen). */
const stateA = demoHudCoreState(95.4);
const stateB = demoHudCoreState(96.1);

function vmA() {
  return hudViewModel(W, H, stateA);
}

/** Zählender Fake-Rasterer (kein document nötig). */
function fakeCache() {
  let rasters = 0;
  const cache = createHudTextCache((_key, _color, text): RasterTarget => {
    rasters++;
    return { width: text.length * GLYPH_ADVANCE, height: GLYPH_H };
  });
  return { cache, count: () => rasters };
}

/** Alle Text-Keys eines Ops-Plans (Reihenfolge stabil). */
function textKeys(ops: HudOp[]): string[] {
  return ops.filter((o) => o.kind === "text").map((o) => (o as { key: string }).key);
}

describe("render3d-hud-bind: ViewModel -> Overlay-Zustand", () => {
  it("ist deterministisch: gleicher Zustand -> identischer Ops-Plan", () => {
    const cache = fakeCache().cache;
    const a1 = planHudOverlay(vmA(), cache);
    const a2 = planHudOverlay(vmA(), cache);
    expect(JSON.stringify(a1)).toBe(JSON.stringify(a2));
  });

  it("enthält die Kernzeilen: Streifen, XP, HP, Top-Texte, Icons, Slots", () => {
    const cache = fakeCache().cache;
    const ops = planHudOverlay(vmA(), cache);
    const texts = ops.filter((o) => o.kind === "text").map((o) => (o as { text: string }).text);
    expect(texts).toContain("LV 5"); // demoHudCoreState(95.4): level 1+floor(95.4/20)
    expect(texts).toContain("01:35");
    expect(texts).toContain("KILL 352");
    expect(texts).toContain("HP");
    const rects = ops.filter((o) => o.kind === "rect") as Extract<HudOp, { kind: "rect" }>[];
    // Streifen (nightDeep, Alpha 0.82) vorhanden
    expect(rects.some((r) => r.w === W && r.h === 12 && r.alpha === 0.82)).toBe(true);
    // 4 Icon-Slots (2 Waffen + 2 Passives) als Icon-Quads über die Atlas-Zellen
    // (m11-render3d-hud-icons-bind K2: Platzhalter-Rahmen ersetzt)
    const iconOps = ops.filter((o) => o.kind === "icon") as Extract<HudOp, { kind: "icon" }>[];
    expect(iconOps).toHaveLength(4);
    expect(iconOps.every((o) => o.w === 16 && o.h === 16)).toBe(true);
    expect(new Set(iconOps.map((o) => o.key)).size).toBe(4);
  });

  it("ist nicht identisch bei anderem Zustand (Timer/HP ändern sich)", () => {
    const cache = fakeCache().cache;
    const a = planHudOverlay(vmA(), cache);
    const b = planHudOverlay(hudViewModel(W, H, stateB), cache);
    expect(JSON.stringify(a)).not.toBe(JSON.stringify(b));
  });
});

describe("render3d-hud-bind: Anker identisch zur v1-HUD-Geometrie", () => {
  it("ViewModel-Boxen === hudAnchorBoxes (hud-core-Konstanten)", () => {
    const vm = vmA();
    const boxes = hudAnchorBoxes(W, H, {
      iconCount: Math.min(12, stateA.weapons.length + stateA.passives.length),
    });
    expect(vm.top.level.box).toEqual(boxes.level);
    expect(vm.top.timer.box).toEqual(boxes.timer);
    expect(vm.top.kills.box).toEqual(boxes.kills);
    expect(vm.xp.bg).toEqual(boxes.xp);
    expect(vm.hp.box).toEqual(boxes.hp);
    expect(vm.iconRow.bg).toEqual(boxes["iconrow-bg"]);
    expect(vm.iconRow.icons).toEqual(boxes.icons);
    expect(vm.evoHint.box).toEqual(boxes["evo-hint"]);
  });

  it("Draw-x je Origin liegt in der Anker-Box und ist ganzzahlig", () => {
    const vm = vmA();
    for (const t of [vm.top.level, vm.top.timer, vm.top.kills] as const) {
      const x = textDrawX(t.text, t.box, t.origin);
      expect(Number.isInteger(x)).toBe(true);
      expect(x).toBeGreaterThanOrEqual(t.box.x);
      expect(x + t.text.length * GLYPH_ADVANCE).toBeLessThanOrEqual(t.box.x + t.box.w);
    }
  });
});

describe("render3d-hud-bind: kein Glyph-Rebuild bei stehendem HUD", () => {
  it("stehendes HUD: zweiter Frame rasteret NICHT neu", () => {
    const { cache, count } = fakeCache();
    // Frame 1: jede Text-Op rastert einmal.
    for (const op of planHudOverlay(vmA(), cache)) {
      if (op.kind === "text") cache.canvas(op.key);
    }
    const afterFrame1 = count();
    expect(afterFrame1).toBeGreaterThan(0);
    // Frame 2: gleicher Zustand -> gleiche Keys -> nur Cache-Hits.
    for (const op of planHudOverlay(vmA(), cache)) {
      if (op.kind === "text") cache.canvas(op.key);
    }
    expect(count()).toBe(afterFrame1);
  });

  it("geänderter Text (Timer läuft): genau EIN neuer Raster", () => {
    const { cache, count } = fakeCache();
    for (const op of planHudOverlay(vmA(), cache)) {
      if (op.kind === "text") cache.canvas(op.key);
    }
    const before = count();
    const keysBefore = new Set(textKeys(planHudOverlay(vmA(), cache)));
    for (const op of planHudOverlay(hudViewModel(W, H, stateB), cache)) {
      if (op.kind === "text") cache.canvas(op.key);
    }
    // Genau die Texte, die sich wirklich ändern, rasteren neu — hier Timer
    // ("01:36" statt "01:35") und Kills (352 -> 355); Rest = Cache-Hits.
    const newKeys = textKeys(planHudOverlay(hudViewModel(W, H, stateB), cache))
      .filter((k) => !keysBefore.has(k));
    expect(newKeys).toHaveLength(2);
    expect(newKeys.some((k) => k.includes("01:36"))).toBe(true);
    expect(newKeys.some((k) => k.includes("KILL 355"))).toBe(true);
    expect(count()).toBe(before + 2);
  });

  it("Text-Keys hängen an Farbe UND Text (kein Farb-Bleed im Cache)", () => {
    const { cache } = fakeCache();
    const k1 = cache.key(C.bone, "HP");
    const k2 = cache.key(C.lantern, "HP");
    expect(k1).not.toBe(k2);
  });
});

describe("render3d-hud-bind: crisp (K3-Regel)", () => {
  it("auditHudOps ist leer (ganzzahlig, im Puffer, Alpha ok) — beide Formate", () => {
    const cache = fakeCache().cache;
    for (const [w, h] of [[640, 360], [960, 540]] as const) {
      const vm = hudViewModel(w, h, stateA);
      const ops = planHudOverlay(vm, cache);
      expect(auditHudOps(ops, w, h)).toEqual([]);
    }
  });

  it("Overlay-Größe ist ein GANZZAHLIGES Vielfaches der Render-Auflösung", () => {
    // Die Skala kommt aus EINER reinen Formel (hud.ts) — WebGL- und HUD-Canvas
    // teilen sie; der Test sagt die richtige Skalierung, main.ts dreht nichts.
    const formats: [number, number, number, number][] = [
      [640, 360, 640, 360], // Probe-Format 1: 1:1
      [780, 360, 640, 360], // Probe-Format 2 (780×360-Fenster @3): Skala 1, Rand rechts
      [960, 540, 960, 540], // Probe-Format 3: 1:1
      [2560, 1600, 1280, 800], // native Stufe: Skala 2
      [2340, 1080, 1280, 720], // 780×360@3-Gerätepixel, host-Stufe
    ];
    for (const [vw, vh, rw, rh] of formats) {
      const { w, h, scale } = hudDisplaySize(vw, vh, rw, rh);
      expect(Number.isInteger(scale)).toBe(true);
      expect(scale).toBeGreaterThanOrEqual(1);
      expect(w).toBe(rw * scale);
      expect(h).toBe(rh * scale);
      expect(w).toBeLessThanOrEqual(vw * scale + rw * scale); // nie größer als nötig
      expect(w % rw).toBe(0); // ganzzahliges Vielfaches — 0 fraktionale Kanten
      expect(h % rh).toBe(0);
    }
    // Unter grenzwertig kleinen Viewports wird NICHT unter 1 verkleinert.
    expect(hudDisplaySize(100, 50, 640, 360).scale).toBe(1);
  });

  it("Füllbreiten sind ganzzahlig und <= Basisbreite", () => {
    const cache = fakeCache().cache;
    const vm = vmA();
    const ops = planHudOverlay(vm, cache);
    const fills = (ops as Extract<HudOp, { kind: "rect" }>[]).filter(
      (r) => r.colorIndex === C.amber,
    );
    expect(fills.length).toBeGreaterThanOrEqual(1);
    for (const f of fills) {
      expect(Number.isInteger(f.w)).toBe(true);
      expect(f.w).toBeLessThanOrEqual(vm.xp.bg.w - 2);
    }
  });

  it("auditHudOps meldet fraktionale Verstoßwerte", () => {
    const bad: HudOp[] = [{ kind: "rect", x: 1.5, y: 0, w: 4, h: 2, colorIndex: 0, alpha: 1 }];
    expect(auditHudOps(bad, 640, 360)).toHaveLength(1);
  });
});

describe("render3d-hud-bind: demoHudCoreState (Seam bis sim-bind)", () => {
  it("ist deterministisch und liefert vollständigen HudCoreState", () => {
    expect(JSON.stringify(demoHudCoreState(10))).toBe(JSON.stringify(demoHudCoreState(10)));
    const s = demoHudCoreState(10);
    expect(s.maxHp).toBe(270);
    expect(s.hp).toBeLessThanOrEqual(s.maxHp);
    expect(s.xpRatio).toBeGreaterThanOrEqual(0);
    expect(s.xpRatio).toBeLessThan(1);
  });
});
