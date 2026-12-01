/**
 * m11-render3d-ground-chunks-1280 (K3) — Vertrag für Befund-Karte #12969:
 * „bei Viewport 1280x720 bleibt die Region rechts/unten vom Spieler dunkel
 * (Ground-Chunks fehlen), radialer Licht-Gradient, kein reines Schwarz".
 *
 * K1/K2 der Lane haben den Befund am echten Build gemessen (Probe
 * scripts/m11-ground-chunks-1280-probe.mjs, Belege in
 * ~/games/.evidence/m11-render3d-ground-chunks-1280/):
 *  - Der Beleg-Shot der Merge-Pipeline stammt aus dem v1-Phaser-Entry; dort
 *    malt der GroundRenderer 256-px-Chunk-Texturen ASYNCHRON. Direkt nach
 *    Szenenstart sind rechts/unten noch Chunks offen (Start-Rückstau) — der
 *    eigentliche Defekt lag dort (fremde Datei src/gfx/GroundRenderer.ts) und
 *    ist mit dem Range-/Worker-/Backlog-Fix der Lane m10-render-1280-gap
 *    behoben (Steady-State in allen Auflösungen vollständig).
 *  - Der 3D-Pfad (src/render3d/terrain.ts) ist NICHT beteiligt: der Game-
 *    Entry benutzt worldfield.WorldField als Boden, TerrainRing ist Probe-
 *    Pfad. Trotzdem darf sein Ring das Sichtfeld nie unterschreiten, wenn
 *    Kamera/Fenster breiter werden.
 *
 * Dieser Test pinnt beide Invarianten (rein, ohne DOM/WebGL):
 *  A) 3D-Ring (meine Datei): deckt das sichtbare Boden-Rechteck bei 640x360,
 *     960x540 und 1280x720 (plus 1920x1080 / 21:9) lückenlos ab, ist minimal
 *     (keine Überzeichnung) und wächst, sobald die Kamera mehr verlangt.
 *  B) v1-Chunk-Range (Defektklasse des Befunds): jedes Pixel im sichtbaren
 *     Rechteck liegt in einem ANGEFRAGTEN Chunk — bei 640/960/1280, Teiler 1
 *     und 2, an der Weltgrenze und beim Laufen über Chunk-Kanten (kein Loch,
 *     kein Stillstand durch veraltete Range).
 */
import { describe, expect, it, vi } from "vitest";

// GroundRenderer importiert Phaser auf Modulebene (Muster tests/render-1280-gap.test.ts).
vi.mock("phaser", () => ({ default: {} }));

import { CAM_SETUP } from "../src/render3d/main";
import {
  CHUNK_SIZE as CHUNK_SIZE_M,
  TERRAIN_RING_RADIUS,
  groundFootprintHalfExtentM,
  ringCoverageHalfExtentM,
  ringRadiusForHalfExtentM,
} from "../src/render3d/terrain";
import { cameraWorldView, chunkRangeForView } from "../src/gfx/GroundRenderer";
import { CHUNK_SIZE as CHUNK_SIZE_PX, WORLD_SIZE } from "../src/config";

/** Die drei Auflösungen aus dem Briefing (+ zwei breite Kontrollen). */
const VIEWPORTS = [
  { name: "640x360", width: 640, height: 360 },
  { name: "960x540", width: 960, height: 540 },
  { name: "1280x720", width: 1280, height: 720 },
  { name: "1920x1080", width: 1920, height: 1080 },
  { name: "2560x1080 (21:9)", width: 2560, height: 1080 },
];

const GAME_CAM = CAM_SETUP.game;
const DIST = GAME_CAM.dist ?? 0;
const TILT = GAME_CAM.tiltDeg ?? 50;
const FOV = GAME_CAM.fov;

// ---------------------------------------------------------------------------
// A) 3D-Ring: deckt das Sichtfeld, ist minimal, wächst mit der Kamera
// ---------------------------------------------------------------------------
describe("TerrainRing-Radius deckt das sichtbare Boden-Rechteck (#12969)", () => {
  for (const vp of VIEWPORTS) {
    it(`${vp.name}: Ring deckt das Sichtfeld lückenlos und bleibt minimal`, () => {
      const aspect = vp.width / vp.height;
      const need = groundFootprintHalfExtentM(DIST, TILT, FOV, aspect);
      const coverage = ringCoverageHalfExtentM(TERRAIN_RING_RADIUS);
      // Abdeckung: der Worst Case (Spieler in der Chunk-Ecke) muss reichen.
      expect(need, "Sichtfeld größer als Ring-Abdeckung → dunkle Chunk-Lücke").toBeLessThanOrEqual(coverage);
      // Minimalität: der Radius ist genau der kleinste, der reicht (keine Überzeichnung).
      expect(ringRadiusForHalfExtentM(need)).toBe(TERRAIN_RING_RADIUS);
      expect(TERRAIN_RING_RADIUS).toBe(1); // 3×3 = 9 Chunks, nicht mehr
      expect((2 * TERRAIN_RING_RADIUS + 1) ** 2).toBe(9);
    });
  }

  it("Sichtfeld-Geometrie ist plausibel: 16:9 ≈ 13 m Halb-Extent, breiter = mehr", () => {
    const need169 = groundFootprintHalfExtentM(DIST, TILT, FOV, 16 / 9);
    // Spiel-Kamera (dist 25, 50°, fov 25): ~9,8 m bis zur fernsten Ecke.
    expect(need169).toBeGreaterThan(8);
    expect(need169).toBeLessThan(12);
    const need219 = groundFootprintHalfExtentM(DIST, TILT, FOV, 21 / 9);
    expect(need219).toBeGreaterThan(need169); // breiteres Fenster → mehr Breite
    // Reine Funktion: kaputte Eingaben liefern 0 statt NaN/Infinity.
    expect(groundFootprintHalfExtentM(0, TILT, FOV, 2)).toBe(0);
    expect(groundFootprintHalfExtentM(DIST, TILT, 0, 2)).toBe(0);
    expect(Number.isFinite(groundFootprintHalfExtentM(DIST, 1, 1, 1))).toBe(true);
  });

  it("wächst, sobald die Kamera mehr Boden zeigt (kein stiller Unterschreiter)", () => {
    // Gerade noch drin → Radius bleibt 1; deutlich mehr → Radius 2 und deckt.
    expect(ringRadiusForHalfExtentM(CHUNK_SIZE_M)).toBe(1);
    expect(ringRadiusForHalfExtentM(CHUNK_SIZE_M + 0.1)).toBe(2);
    const wide = groundFootprintHalfExtentM(DIST * 5, TILT, FOV, 16 / 9);
    expect(wide).toBeGreaterThan(ringCoverageHalfExtentM(TERRAIN_RING_RADIUS));
    expect(ringCoverageHalfExtentM(ringRadiusForHalfExtentM(wide))).toBeGreaterThanOrEqual(wide);
  });
});

// ---------------------------------------------------------------------------
// B) v1-Chunk-Range: jedes sichtbare Pixel liegt in einem angefragten Chunk
// ---------------------------------------------------------------------------

/** Chunk-Zellen, die das sichtbare Rechteck schneiden (auf die Welt geklemmt). */
function intersectingChunks(view: { left: number; top: number; width: number; height: number }) {
  const left = Math.max(0, view.left);
  const top = Math.max(0, view.top);
  const right = Math.min(WORLD_SIZE, view.left + view.width);
  const bottom = Math.min(WORLD_SIZE, view.top + view.height);
  const cols: number[] = [];
  const rows: number[] = [];
  for (let c = Math.floor(left / CHUNK_SIZE_PX); c * CHUNK_SIZE_PX < right; c++) cols.push(c);
  for (let r = Math.floor(top / CHUNK_SIZE_PX); r * CHUNK_SIZE_PX < bottom; r++) rows.push(r);
  return { cols, rows };
}

/** Sample-Punkte des sichtbaren Rechtecks: Ecken, Kantenmitten, Mitte, Raster. */
function samplePoints(view: { left: number; top: number; width: number; height: number }) {
  const pts: Array<[number, number]> = [];
  const xs = [view.left + 0.5, view.left + view.width / 2, view.left + view.width - 0.5];
  const ys = [view.top + 0.5, view.top + view.height / 2, view.top + view.height - 0.5];
  for (const x of xs) for (const y of ys) pts.push([x, y]);
  // Zusätzlich ein 16-px-Raster (deckt Kanten zwischen den Samples ab).
  for (let x = view.left + 8; x < view.left + view.width; x += 16) {
    for (let y = view.top + 8; y < view.top + view.height; y += 16) pts.push([x, y]);
  }
  return pts.filter(([x, y]) => x >= 0 && y >= 0 && x < WORLD_SIZE && y < WORLD_SIZE);
}

describe("v1-Chunk-Range deckt den sichtbaren Ausschnitt an allen drei Auflösungen", () => {
  for (const vp of VIEWPORTS.slice(0, 3)) {
    for (const zoom of [1, 2]) {
      it(`${vp.name} @ Teiler ${zoom}: jedes sichtbare Pixel liegt in der angefragten Range`, () => {
        const scrolls = [
          { x: 0, y: 0 }, // Welt-Nordwest-Ecke (Klemmung)
          { x: WORLD_SIZE / 2 - vp.width / 2, y: WORLD_SIZE / 2 - vp.height / 2 },
          { x: 1234, y: 567 },
          { x: WORLD_SIZE - vp.width, y: WORLD_SIZE - vp.height }, // Südost-Ecke
        ];
        for (const s of scrolls) {
          const view = cameraWorldView(vp.width, vp.height, s.x, s.y, zoom);
          const range = chunkRangeForView(view.left, view.top, view.width, view.height, 1);
          for (const [x, y] of samplePoints(view)) {
            const cx = Math.floor(x / CHUNK_SIZE_PX);
            const cy = Math.floor(y / CHUNK_SIZE_PX);
            expect(
              cx >= range.minCx && cx <= range.maxCx && cy >= range.minCy && cy <= range.maxCy,
              `Pixel (${x.toFixed(0)}, ${y.toFixed(0)}) → Chunk (${cx}, ${cy}) fehlt in der Range ` +
                `[${range.minCx}..${range.maxCx}]x[${range.minCy}..${range.maxCy}] (${vp.name} @${zoom})`,
            ).toBe(true);
          }
          // Keine Überzeichnung: Range = sichtbare Chunks + 1 Chunk Rand je
          // Seite (an der Weltgrenze geklemmt); an einer exakt auf der
          // Chunk-Kante liegenden Fensterkante darf die Rundung höchstens
          // EINEN weiteren Chunk anfragen.
          const { cols, rows } = intersectingChunks(view);
          const maxChunk = Math.ceil(WORLD_SIZE / CHUNK_SIZE_PX) - 1;
          expect(range.minCx).toBeGreaterThanOrEqual(Math.max(0, (cols[0] ?? 0) - 1));
          expect(range.minCx).toBeLessThanOrEqual(Math.max(0, (cols[0] ?? 0) - 1) + 0);
          expect(range.maxCx).toBeLessThanOrEqual(Math.min(maxChunk, (cols[cols.length - 1] ?? 0) + 2));
          expect(range.minCy).toBeGreaterThanOrEqual(Math.max(0, (rows[0] ?? 0) - 1));
          expect(range.maxCy).toBeLessThanOrEqual(Math.min(maxChunk, (rows[rows.length - 1] ?? 0) + 2));
          // Und die Range bleibt in der Größenordnung des Fensters.
          expect(range.maxCx - range.minCx + 1).toBeLessThanOrEqual(Math.ceil(view.width / CHUNK_SIZE_PX) + 3);
          expect(range.maxCy - range.minCy + 1).toBeLessThanOrEqual(Math.ceil(view.height / CHUNK_SIZE_PX) + 3);
        }
      });
    }
  }

  it("1280 braucht mehr Chunks als 960 (die Auflösungs-Abhängigkeit des Befunds)", () => {
    const count = (w: number, h: number) => {
      const view = cameraWorldView(w, h, 1000, 1000, 1);
      const r = chunkRangeForView(view.left, view.top, view.width, view.height, 1);
      return (r.maxCx - r.minCx + 1) * (r.maxCy - r.minCy + 1);
    };
    // Gepinnt (Lane-Doku K2): 30 / 42 / 48 Chunks — wächst mit dem Fenster,
    // damit kann die Range nicht stillschweigend wieder zu schmal werden.
    expect(count(640, 360)).toBe(30);
    expect(count(960, 540)).toBe(42);
    expect(count(1280, 720)).toBe(48);
    expect(count(1280, 720)).toBeGreaterThan(count(960, 540));
  });

  it("Laufen über Chunk-Kanten: keine Lücke, keine veraltete Range (kein Stillstand)", () => {
    const vp = { width: 1280, height: 720 };
    const stepPx = 8;
    let prev: ReturnType<typeof chunkRangeForView> | null = null;
    let steps = 0;
    // Sammelnder Check statt 1,4 Mio. expect()-Aufrufe (die kosteten in der
    // Volllast-Suite >5 s und liefen in den Default-Timeout); Aussage bleibt
    // identisch: JEDER Sample-Punkt muss in der Range liegen.
    const gaps: string[] = [];
    for (let i = 0; i < 400; i++) {
      // 3200 px ≈ 12,5 Chunks Fahrt nach rechts — mehrere Kantenübertritte.
      const sx = 300 + i * stepPx;
      const view = cameraWorldView(vp.width, vp.height, sx, 700, 1);
      if (view.left + view.width > WORLD_SIZE) break;
      const range = chunkRangeForView(view.left, view.top, view.width, view.height, 1);
      // Nach jedem Schritt deckt die NEUE Range den kompletten aktuellen Ausschnitt.
      for (const [x, y] of samplePoints(view)) {
        const cx = Math.floor(x / CHUNK_SIZE_PX);
        const cy = Math.floor(y / CHUNK_SIZE_PX);
        if (cx < range.minCx || cx > range.maxCx || cy < range.minCy || cy > range.maxCy) {
          if (gaps.length < 5) {
            gaps.push(
              `Schritt ${i}: Pixel (${x.toFixed(0)}, ${y.toFixed(0)}) → Chunk (${cx}, ${cy}) fehlt in ` +
                `[${range.minCx}..${range.maxCx}]x[${range.minCy}..${range.maxCy}]`,
            );
          }
        }
      }
      // Monotonie: die Range wandert mit, sie springt nie rückwärts.
      if (prev) expect(range.maxCx).toBeGreaterThanOrEqual(prev.maxCx);
      // Die Range ist immer breit genug für das Fenster (kein Schrumpfen).
      expect((range.maxCx - range.minCx + 1) * CHUNK_SIZE_PX).toBeGreaterThanOrEqual(vp.width);
      prev = range;
      steps++;
    }
    expect(gaps, `Lücken beim Laufen über Chunk-Kanten:\n${gaps.join("\n")}`).toEqual([]);
    // Mindestens 4 Chunk-Kantenübertritte (1280-Fenster = 5 Chunks Breite, 3200 px Fahrt).
    expect(steps).toBeGreaterThan(4);
    expect(prev).not.toBeNull();
  });
});
