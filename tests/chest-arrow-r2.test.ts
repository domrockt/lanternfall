import { describe, expect, it, vi } from "vitest";
// ChestSystem und UI.ts importieren Phaser (Szene/Container/Grafikobjekte).
// Die reine Layout-Funktion und die Anker-Geometrie brauchen kein DOM; der
// Phaser-Stub ist derselbe wie in tests/hud-anchor.test.ts.
vi.mock("phaser", () => {
  class Scene { constructor(_key?: string) { /* Stub */ } }
  class Container { constructor(_scene?: unknown, _x?: number, _y?: number) { /* Stub */ } }
  return { default: { Scene, GameObjects: { Container } } };
});
import {
  CHEST_ARROW_HALF_PX,
  CHEST_ARROW_HUD_BOTTOM,
  CHEST_ARROW_INSET,
  CHEST_ARROW_MARGIN,
  CHEST_ARROW_SAFE_TOP,
  computeChestArrow,
  type ArrowView,
} from "../src/systems/ChestSystem";
import { hudAnchorBoxes, type AnchorBox } from "../src/scenes/UI";

/**
 * m11-chest-arrow-randfall-r2 K3: Vertrag des Randpfeil-Layouts.
 *
 * Vorher-Stand (Commit cfee187a2, `shots/abnahme/m11-chest-arrow-r2-before.json`):
 * bei nach oben zeigenden Truhen lag der Pfeil (Mitte y = 24, Sprite 22 px hoch
 * -> 13…35 px) im HUD-Topstreifen (Unterkante 32 px, `hudAnchorBoxes`) und war
 * dort von der UI-Szene verdeckt. Deshalb sind die HUD-Assertions in diesem
 * Test auf dem Vorher-Stand rot.
 *
 * Geprüft wird die reine Funktion gegen die echten HUD-Anker aus
 * `src/scenes/UI.ts` (keine duplizierten Zahlen) in allen Abnahme-Formaten und
 * mit dem Boss-Intro-Zoom.
 */

const FORMATS: Array<{ label: string; width: number; height: number }> = [
  { label: "640x360", width: 640, height: 360 },
  { label: "780x360", width: 780, height: 360 },
  { label: "1280x720", width: 1280, height: 720 },
];
const ZOOMS = [1, 1.14];
const DIRECTIONS: Array<{ label: string; dx: number; dy: number }> = [
  { label: "links", dx: -1, dy: 0 }, { label: "rechts", dx: 1, dy: 0 },
  { label: "oben", dx: 0, dy: -1 }, { label: "unten", dx: 0, dy: 1 },
  { label: "oben-links", dx: -1, dy: -1 }, { label: "oben-rechts", dx: 1, dy: -1 },
  { label: "unten-links", dx: -1, dy: 1 }, { label: "unten-rechts", dx: 1, dy: 1 },
];
/** Spielfeld-Kante (WORLD_SIZE = TILE * WORLD_TILES). */
const WORLD = 4096;
/** Truhe weit hinter dem Rand (wie die Browser-Probe). */
const FAR = 1500;
/** Kameramitte der Messung: Spielfeldmitte, wie im Lauf (teleport 1000,1000). */
const CENTER_X = 1000;
const CENTER_Y = 1000;

/** ArrowView, wie ChestSystem.computeArrowLayout sie aus der Kamera liest. */
function view(width: number, height: number, zoom: number): ArrowView {
  const vw = width / zoom;
  const vh = height / zoom;
  return {
    width,
    height,
    viewX: CENTER_X - vw / 2,
    viewY: CENTER_Y - vh / 2,
    viewWidth: vw,
    viewHeight: vh,
    zoom,
  };
}

/** Gerenderte Screen-Position eines scrollFactor-0-Objekts (Zoom um Mitte). */
function renderPos(layout: { x: number; y: number }, v: ArrowView) {
  return {
    x: v.width / 2 + (layout.x - v.width / 2) * v.zoom,
    y: v.height / 2 + (layout.y - v.height / 2) * v.zoom,
  };
}

function angleDiffDeg(a: number, b: number): number {
  return Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b))) * 180 / Math.PI;
}

/** Winkel von der View-Mitte zur Truhe (wahre Richtung, Screen-Raum). */
function trueAngle(v: ArrowView, chestX: number, chestY: number): number {
  const sx = v.width / 2 + (chestX - (v.viewX + v.viewWidth / 2)) * v.zoom;
  const sy = v.height / 2 + (chestY - (v.viewY + v.viewHeight / 2)) * v.zoom;
  return Math.atan2(sy - v.height / 2, sx - v.width / 2);
}

function overlaps(a: AnchorBox, b: AnchorBox): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

/** Rechteck des gerenderten Pfeils (16 px Textur x scale 1.35 -> 22 px). */
function arrowBox(rp: { x: number; y: number }): AnchorBox {
  return { x: rp.x - CHEST_ARROW_HALF_PX, y: rp.y - CHEST_ARROW_HALF_PX, w: CHEST_ARROW_HALF_PX * 2, h: CHEST_ARROW_HALF_PX * 2 };
}

describe("m11-chest-arrow-r2: Randpfeil-Vertrag (Formate x 8 Raender x Zoom)", () => {
  it("HUD-Schutzzone ist an die echten HUD-Anker gebunden (Unterkante 32 px)", () => {
    for (const fmt of FORMATS) {
      const boxes = hudAnchorBoxes(fmt.width, fmt.height);
      const maxBottom = Math.max(...Object.values(boxes).map((b) => b.y + b.h));
      expect(maxBottom, fmt.label).toBe(CHEST_ARROW_HUD_BOTTOM);
    }
    expect(CHEST_ARROW_SAFE_TOP).toBe(CHEST_ARROW_HUD_BOTTOM + CHEST_ARROW_HALF_PX + 1);
    expect(CHEST_ARROW_SAFE_TOP).toBeGreaterThan(CHEST_ARROW_MARGIN);
  });

  it("alle 8 Raender, 3 Formate x Zoom 1 und 1.14: sichtbar, <=5 Grad, im View, nicht im HUD", () => {
    for (const fmt of FORMATS) {
      for (const zoom of ZOOMS) {
        const v = view(fmt.width, fmt.height, zoom);
        const cx = v.viewX + v.viewWidth / 2;
        const cy = v.viewY + v.viewHeight / 2;
        for (const dir of DIRECTIONS) {
          const label = `${fmt.label} zoom ${zoom} ${dir.label}`;
          const chestX = cx + dir.dx * (v.viewWidth / 2 + FAR);
          const chestY = cy + dir.dy * (v.viewHeight / 2 + FAR);
          const layout = computeChestArrow(v, chestX, chestY);
          expect(layout.visible, label).toBe(true);

          // Winkel: Pfeil zeigt in Truchenrichtung (auch der gerenderte Punkt
          // liegt auf dem Strahl Mitte -> Truhe).
          const expAngle = trueAngle(v, chestX, chestY);
          expect(angleDiffDeg(layout.angle, expAngle), label).toBeLessThanOrEqual(5);
          const rp = renderPos(layout, v);
          const rAngle = Math.atan2(rp.y - fmt.height / 2, rp.x - fmt.width / 2);
          expect(angleDiffDeg(rAngle, expAngle), label).toBeLessThanOrEqual(5);

          // Nie ausserhalb des Views: komplettes Pfeilrechteck im Viewport.
          expect(rp.x - CHEST_ARROW_HALF_PX, label).toBeGreaterThanOrEqual(0);
          expect(rp.x + CHEST_ARROW_HALF_PX, label).toBeLessThanOrEqual(fmt.width);
          expect(rp.y - CHEST_ARROW_HALF_PX, label).toBeGreaterThanOrEqual(0);
          expect(rp.y + CHEST_ARROW_HALF_PX, label).toBeLessThanOrEqual(fmt.height);
          // ... und auf der Margin-Kante (kein Losloesen vom Rand).
          expect(rp.x, label).toBeGreaterThanOrEqual(CHEST_ARROW_MARGIN - 1);
          expect(rp.x, label).toBeLessThanOrEqual(fmt.width - CHEST_ARROW_MARGIN + 1);
          expect(rp.y, label).toBeGreaterThanOrEqual(CHEST_ARROW_MARGIN - 1);
          expect(rp.y, label).toBeLessThanOrEqual(fmt.height - CHEST_ARROW_MARGIN + 1);

          // Nie hinter HUD/HP-Leiste: kein HUD-Anker schneidet das Pfeilrechteck.
          const box = arrowBox(rp);
          for (const [name, hudBox] of Object.entries(hudAnchorBoxes(fmt.width, fmt.height))) {
            expect(overlaps(box, hudBox), `${label} ueberdeckt HUD ${name}`).toBe(false);
          }
        }
      }
    }
  });

  it("Extreme Kamerapositionen (Welt-Ecken) halten die HUD-Invariante", () => {
    for (const fmt of FORMATS) {
      const hud = Object.values(hudAnchorBoxes(fmt.width, fmt.height));
      for (const [viewX, viewY] of [[0, 0], [WORLD - fmt.width, WORLD - fmt.height]] as const) {
        const v: ArrowView = {
          width: fmt.width, height: fmt.height,
          viewX, viewY, viewWidth: fmt.width, viewHeight: fmt.height, zoom: 1,
        };
        const cx = viewX + fmt.width / 2;
        const cy = viewY + fmt.height / 2;
        for (const dir of DIRECTIONS) {
          const chestX = cx + dir.dx * (WORLD + 1000);
          const chestY = cy + dir.dy * (WORLD + 1000);
          const layout = computeChestArrow(v, chestX, chestY);
          expect(layout.visible).toBe(true);
          const rp = renderPos(layout, v);
          const box = arrowBox(rp);
          for (const hudBox of hud) expect(overlaps(box, hudBox)).toBe(false);
          expect(rp.x - CHEST_ARROW_HALF_PX).toBeGreaterThanOrEqual(0);
          expect(rp.y - CHEST_ARROW_HALF_PX).toBeGreaterThanOrEqual(0);
          expect(rp.x + CHEST_ARROW_HALF_PX).toBeLessThanOrEqual(fmt.width);
          expect(rp.y + CHEST_ARROW_HALF_PX).toBeLessThanOrEqual(fmt.height);
        }
      }
    }
  });

  it("visible=false nur, wenn die Truhe wirklich im Blick ist (8-px-Inset, alle Formate)", () => {
    for (const fmt of FORMATS) {
      const v = view(fmt.width, fmt.height, 1);
      const cx = v.viewX + v.viewWidth / 2;
      const cy = v.viewY + v.viewHeight / 2;
      // Mitte und knapp innerhalb des Einzugs -> aus.
      expect(computeChestArrow(v, cx, cy).visible, fmt.label).toBe(false);
      expect(computeChestArrow(v, v.viewX + CHEST_ARROW_INSET + 2, cy).visible).toBe(false);
      expect(computeChestArrow(v, cx, v.viewY + CHEST_ARROW_INSET + 2).visible).toBe(false);
      // ein Pixel ausserhalb des Einzugs -> an.
      expect(computeChestArrow(v, v.viewX + CHEST_ARROW_INSET - 2, cy).visible, fmt.label).toBe(true);
      expect(computeChestArrow(v, cx, v.viewY + CHEST_ARROW_INSET - 2).visible, fmt.label).toBe(true);
    }
  });

  it("Determinismus: zwei Laeufe liefern identische Werte", () => {
    const v = view(640, 360, 1.14);
    const a = computeChestArrow(v, v.viewX + v.viewWidth / 2 - 900, v.viewY - 1200);
    const b = computeChestArrow(v, v.viewX + v.viewWidth / 2 - 900, v.viewY - 1200);
    expect(b).toEqual(a);
  });
});
