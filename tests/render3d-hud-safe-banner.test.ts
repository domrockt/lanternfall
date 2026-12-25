/**
 * Lane m11-render3d-hud-safe-banner (K4): Guard-Tests für das safe-aware
 * Boss-Banner (src/render3d/hud.ts).
 *
 * Geprüft wird der SAFE-AWARE Pfad: `bossBannerViewModel(w, state, safe)` als
 * 3. Arg an `planHudOverlay` neben einem Kern-ViewModel MIT demselben safe
 * (der Legacy-Einstieg `hudViewModelWithBoss` bleibt vertraglich safe-blind —
 * das pinnt der Bestands-Test tests/render3d-hud-boss-banner.test.ts und wird
 * hier NICHT angetastet, sondern als Bitgleichkeits-Vertrag gepinnt).
 *
 * AC:
 * - 0 Überlappungen der Boss-Ops mit allen Kern-HUD-Zonen je getestetem
 *   safe-Tripel (top 0/47/20 × Seiten-Inset 0/12).
 * - Legacy-Aufruf ohne safe bitgleich (strukturell + Op-identisch).
 * - Platten-Zentrierung: Titel >= Platte-Mitte (vertikal 1-px-zentriert,
 *   horizontal zentriert).
 * - Kerning „KA|EL": min. 1 leere Spalte zwischen je zwei Nachbar-Glyphen.
 */
import { describe, expect, it } from "vitest";
import {
  bossBarGeometry,
  bossNamePlateRect,
  hudAnchorBoxes,
  type AnchorBox,
} from "../src/ui/hud-core";
import { GLYPHS } from "../src/gfx/glyphs";
import { hudViewModel } from "../src/ui/hud";
import {
  BOSS_PLATE_Y,
  BOSS_TITLE_DY,
  BOSS_PLATE_H,
  GLYPH_H,
  GLYPH_ADVANCE,
  bossBannerTopOffset,
  bossBannerViewModel,
  createHudTextCache,
  demoHudCoreState,
  hudViewModelWithBoss,
  planHudOverlay,
  textDrawX,
  auditHudOps,
  type HudOp,
} from "../src/render3d/hud";

const W = 640;
const H = 360;
const { cache } = { cache: createHudTextCache() };

interface Rect { x: number; y: number; w: number; h: number }

const intersects = (a: Rect, b: Rect): boolean =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

const opRect = (op: HudOp): Rect | null =>
  op.kind === "rect"
    ? { x: op.x, y: op.y, w: op.w, h: op.h }
    : op.kind === "icon"
      ? { x: op.x, y: op.y, w: op.w, h: op.h }
      : { x: op.x, y: op.y, w: op.text.length * GLYPH_ADVANCE, h: GLYPH_H };

/** Boss-Ops robust per Diff gegen den Kern-Plan (Muster m11-render3d-hud-boss-banner). */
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

/** Safe-Tripel je AC: top 0/47/20 × Seiten-Inset. */
const TRIPLES = [
  { name: "top=0 side=0", top: 0, side: 0 },
  { name: "top=47 side=0", top: 47, side: 0 },
  { name: "top=20 side=0", top: 20, side: 0 },
  { name: "top=0 side=12", top: 0, side: 12 },
  { name: "top=47 side=12", top: 47, side: 12 },
  { name: "top=20 side=12", top: 20, side: 12 },
] as const;

const PHASES = ["none", "announce", "active"] as const;
const FORMATS = [640, 960, 1280] as const;

describe("m11-render3d-hud-safe-banner K4: safe-aware Boss-Banner", () => {
  it(`0 Überlappungen je safe-Tripel (${TRIPLES.length} Tripel × ${PHASES.length} Phasen × ${FORMATS.length} Formate) — Banner-Kanten an hud-core-topOff`, () => {
    let checked = 0;
    for (const fmt of FORMATS) {
      for (const t of TRIPLES) {
        const safe = { top: t.top, left: t.side, right: t.side, bottom: 0 };
        for (const phase of PHASES) {
          const state = demoHudCoreState(120.5, phase);
          const vm = hudViewModel(fmt, H, state, safe);
          const bossVm = bossBannerViewModel(fmt, state, safe);
          const ops = planHudOverlay(vm, cache, bossVm);
          const coreOps = planHudOverlay(hudViewModel(fmt, H, demoHudCoreState(120.5), safe), cache);
          // Crisp-Regel bleibt intakt (alles ganzzahlig im Overlay-Puffer).
          expect(auditHudOps(ops, fmt, H)).toEqual([]);
          for (const b of bossRects(ops, coreOps)) {
            for (const zone of Object.values(
              hudAnchorBoxes(fmt, H, { iconCount: 4 }, safe),
            ) as AnchorBox[]) {
              expect({ rect: b, zone, triple: t.name, phase, fmt })
                .toEqual(expect.objectContaining({ phase }));
              expect(intersects(b, zone)).toBe(false);
            }
          }
          // Banner-Kanten liegen exakt am hud-core-topOff (Relativgeometrie
          // wie bei top=0 — das ist die AC-Trägersubstanz des K2-Fixes).
          const g = bossBarGeometry(fmt);
          if (bossVm?.plate) expect(bossVm.plate.y).toBe(BOSS_PLATE_Y + bossBannerTopOffset(safe));
          if (bossVm?.bar) expect(bossVm.bar.box.y).toBe(44 + bossBannerTopOffset(safe));
          if (bossVm?.countdown) {
            expect(bossVm.countdown.y).toBe(58 + bossBannerTopOffset(safe));
            expect(bossVm.countdown.box).toEqual({
              x: g.left, y: 58 + bossBannerTopOffset(safe), w: g.barW, h: 7,
            });
          }
          checked++;
        }
      }
    }
    expect(checked).toBe(TRIPLES.length * PHASES.length * FORMATS.length);
  });

  it("Legacy-Aufruf ohne safe bleibt bitgleich (vertraglicher Fallback)", () => {
    for (const phase of PHASES) {
      const state = demoHudCoreState(120.5, phase);
      // Strukturell: safe=undefined === explizite Null-Insets.
      expect(JSON.stringify(bossBannerViewModel(W, state)))
        .toBe(JSON.stringify(bossBannerViewModel(W, state, { left: 0, right: 0, top: 0, bottom: 0 })));
      // Op-identisch: Legacy-Einstieg (hudViewModelWithBoss) == Kern-Plan +
      // safe-blindes Banner als 3. Arg.
      expect(planHudOverlay(hudViewModelWithBoss(W, H, state), cache))
        .toEqual(planHudOverlay(hudViewModel(W, H, state), cache, bossBannerViewModel(W, state)));
    }
    // Vertrag: hudViewModelWithBoss leitet safe NICHT an den Banner weiter —
    // auch mit top-Inset bleibt die Platte auf BOSS_PLATE_Y (safe-blind).
    const vmTop = hudViewModelWithBoss(W, H, demoHudCoreState(120.5, "announce"), { top: 47 });
    expect(vmTop.boss?.plate?.y).toBe(BOSS_PLATE_Y);
    expect(vmTop.strip.y).toBe(46); // Kern-HUD IST safe-aware (topOff 46)
  });

  it("Platten-Zentrierung: Titel vertikal 1-px-zentriert und horizontal >= Platte-Mitte", () => {
    const state = demoHudCoreState(120.5, "announce");
    for (const safe of [undefined, { top: 20, left: 12, right: 12, bottom: 0 }] as const) {
      const vm = bossBannerViewModel(W, state, safe)!;
      const plate = vm.plate!;
      const title = vm.title!;
      expect(title.text).toBe("KAEL");
      // Vertikal: topPad >= (plateH - glyphH)/2 und bottomPad <= topPad
      // (1-px-Zentrierung: oben 4 / unten 1 in der 12-px-Platte).
      const topPad = title.y - plate.y;
      const bottomPad = plate.h - topPad - GLYPH_H;
      expect(plate.h).toBe(BOSS_PLATE_H);
      expect(topPad).toBeGreaterThanOrEqual((plate.h - GLYPH_H) / 2);
      expect(bottomPad).toBeLessThanOrEqual(topPad);
      expect(topPad).toBe(BOSS_TITLE_DY);
      expect(bottomPad).toBeGreaterThanOrEqual(0);
      // Horizontal: Textmitte >= Plattenmitte (Math.round-Raster, max. 0.5 px).
      const drawX = textDrawX(title.text, title.box, "center");
      const textMid = drawX + (title.text.length * GLYPH_ADVANCE) / 2;
      const plateMid = plate.x + plate.w / 2;
      expect(textMid).toBeGreaterThanOrEqual(plateMid - 0.5);
      expect(textMid).toBeLessThanOrEqual(plateMid + 0.5);
    }
    // Platte selbst bleibt exakt am hud-core-Anker (nur y verschoben).
    const g = bossBarGeometry(W);
    expect(bossBannerViewModel(W, state)!.plate)
      .toEqual({ ...bossNamePlateRect(W), y: BOSS_PLATE_Y, h: BOSS_PLATE_H });
    expect(g.barW).toBe(236);
  });

  it("bossBannerTopOffset: Legacy 0, sonst exakt der hud-core-topOff", () => {
    expect(bossBannerTopOffset(undefined)).toBe(0);
    expect(bossBannerTopOffset({ top: 0 })).toBe(0);
    expect(bossBannerTopOffset({ top: 1 })).toBe(0);
    expect(bossBannerTopOffset({ top: 2 })).toBe(1);
    expect(bossBannerTopOffset({ top: 20 })).toBe(19);
    expect(bossBannerTopOffset({ top: 47 })).toBe(46);
  });

  it("Kerning 'KAEL': min. 1 leere Spalte zwischen je zwei Nachbar-Glyphen (keine Kollision)", () => {
    const text = "KAEL";
    for (let i = 0; i < text.length - 1; i++) {
      const left = GLYPHS[text[i]];
      const right = GLYPHS[text[i + 1]];
      for (let y = 0; y < GLYPH_H; y++) {
        const l = left[y].lastIndexOf("1"); // rechtestes Pixel des linken Glyphs
        const r = right[y].indexOf("1"); // linkstes Pixel des rechten Glyphs
        if (l < 0 || r < 0) continue;
        // Leere Spalten zwischen linkem Pixel (Spalte l) und rechtem Pixel
        // (Spalte GLYPH_ADVANCE + r).
        expect(r === 0 ? GLYPH_ADVANCE + r - l - 1 : GLYPH_ADVANCE - l - 1)
          .toBeGreaterThanOrEqual(1);
      }
    }
  });
});
