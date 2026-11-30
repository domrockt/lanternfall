import { describe, expect, it, vi } from "vitest";
// m11-scenes-titel-charselect-v2 K4: v2-Nacht-Look von Title/CharSelect
// (Grafik-Todo 3.8, ZIELBILD 09:45Z). Geprueft werden die reinen Bausteine in
// src/scenes/Title.ts: Anker-Geometrie (moorNightLayout), Paletten-Rampe mit
// warm/kuehl-Pins (moorNightRamp), Luma-Band-Pins gegen die K1-Vorher-Metrik
// (ZIELBILD-Abstand) und der Draw-Pfad (nur Palettenfarben, nur ganzzahlige
// crisp fillRects, deterministisch). Title.ts importiert Phaser (Szene);
// Phaser wird neutral gemockt (Muster tests/title-bg-crisp.test.ts).
vi.mock("phaser", () => {
  class Container {}
  class Scene {}
  return { default: { GameObjects: { Container }, Scene } };
});

import {
  MOOR_NIGHT_SEED,
  drawMoorNightBackdrop,
  moorNightLayout,
  moorNightRamp,
} from "../src/scenes/Title";
import { PAL } from "../src/palette";

const VIEWS: Array<[number, number]> = [
  [640, 360], [780, 360], [480, 360], [640, 540],
];

const lumaOf = (hex: number) =>
  0.2126 * ((hex >> 16) & 255) + 0.7152 * ((hex >> 8) & 255) + 0.0722 * (hex & 255);

describe("moorNightLayout – ganzzahlige Anker im View", () => {
  it.each(VIEWS)("alle Anker ganzzahlig und in-bounds bei %ix%i", (w, h) => {
    const L = moorNightLayout(w, h);
    for (const v of [L.horizonY, L.moonX, L.moonY, L.moonR, L.poolX, L.poolY, L.poolR, L.fogBottomY]) {
      expect(Number.isInteger(v)).toBe(true);
      expect(v).toBeGreaterThanOrEqual(0);
    }
    expect(L.moonX).toBeLessThan(w);
    expect(L.moonY).toBeLessThan(L.horizonY); // Mond im Himmel
    expect(L.poolY).toBeGreaterThan(L.horizonY); // Pool im Boden
    expect(L.fogBottomY).toBeGreaterThan(L.horizonY);
    expect(L.moonR).toBeGreaterThan(0);
    expect(L.poolR).toBeGreaterThan(0);
  });

  it("Pool bleibt kleiner als halbe View (K2-Befund: Riesen-Kreis verdeckt Text)", () => {
    for (const [w, h] of VIEWS) {
      const L = moorNightLayout(w, h);
      expect(L.poolR).toBeLessThanOrEqual(Math.max(w, h) * 0.3);
    }
  });
});

describe("moorNightRamp – nur Palette, warm/kuehl-Pins (ZIELBILD-Bildsprache)", () => {
  const R = moorNightRamp();
  const entries = Object.entries(R) as Array<[string, number]>;

  it("alle Ramp-Werte sind gueltige Paletten-Indizes", () => {
    for (const [name, idx] of entries) {
      expect(idx, name).toBeGreaterThanOrEqual(0);
      expect(idx, name).toBeLessThan(PAL.length);
    }
  });

  it("kuehle Seite: Himmel + Mond-Halo haben B > R (kuehl-blauer Mond)", () => {
    for (const name of ["skyTop", "skyMid", "skyLow", "skyHorizon", "moonHalo"]) {
      const hex = PAL[R[name as keyof typeof R] as number];
      const b = hex & 255;
      const r = (hex >> 16) & 255;
      expect(b, name).toBeGreaterThan(r);
    }
  });

  it("warme Seite: Laternen-Pool + Punkte haben R > B (warme Laterne)", () => {
    for (const name of ["poolCore", "poolMid", "poolEdge", "lanternDot"]) {
      const hex = PAL[R[name as keyof typeof R] as number];
      const b = hex & 255;
      const r = (hex >> 16) & 255;
      expect(r, name).toBeGreaterThan(b);
    }
  });

  it("Luminanz-Ordnung: Himmel oben dunkler als Horizont, Pool hell + warm", () => {
    const l = (name: string) => lumaOf(PAL[R[name as keyof typeof R] as number]);
    expect(l("skyTop")).toBeLessThan(l("skyHorizon"));
    // Pool-Kern deutlich heller als Boden und kuehler Himmel (ZIELBILD-Kreis).
    expect(l("poolCore")).toBeGreaterThan(l("ground") + 40);
    expect(l("poolCore")).toBeGreaterThan(l("skyLow") + 40);
    // Mond hell genug, um als Lichtquelle zu lesen (aber kein Vollweiss-Kasten).
    expect(l("moon")).toBeGreaterThan(l("skyMid") + 60);
    expect(R.moon).not.toBe(13); // nicht lanternWhite — kuehl, nicht v1-warm
  });

  it("Text-Kontrast-Pins: UI-Textfarben heben sich vom Grund ab", () => {
    const l = (idx: number) => lumaOf(PAL[idx]);
    // Titel-/Stat-Text (lantern/bone/paleMist/candleWhite) ueber dunklem Grund.
    for (const textIdx of [21, 10, 9, 12]) {
      expect(l(textIdx)).toBeGreaterThan(l(R.skyMid) + 60);
      expect(l(textIdx)).toBeGreaterThan(l(R.ground) + 60);
    }
  });
});

describe("drawMoorNightBackdrop – Draw-Pfad crisp, palettesnapped, deterministisch", () => {
  interface Op { x: number; y: number; w: number; h: number; fill: string; alpha: number }
  function collect(w: number, h: number): Op[] {
    const ops: Op[] = [];
    let curFill = "";
    let curAlpha = 1;
    const ctx = {
      set fillStyle(v: string) { curFill = v; },
      get fillStyle() { return curFill; },
      set globalAlpha(v: number) { curAlpha = v; },
      get globalAlpha() { return curAlpha; },
      imageSmoothingEnabled: false,
      fillRect(x: number, y: number, rw: number, rh: number) {
        ops.push({ x, y, w: rw, h: rh, fill: curFill, alpha: curAlpha });
      },
    } as unknown as CanvasRenderingContext2D;
    drawMoorNightBackdrop(ctx, w, h);
    return ops;
  }

  it("zeichnet crisp in die View (ganzzahlig, nichts ueber den oberen/linken Rand)", () => {
    const ops = collect(640, 360);
    expect(ops.length).toBeGreaterThan(500); // Boden-Rauschen etc.
    for (const o of ops) {
      expect(o.x).toBeGreaterThanOrEqual(0);
      expect(o.y).toBeGreaterThanOrEqual(0);
      expect(Number.isInteger(o.x) && Number.isInteger(o.y)).toBe(true);
      expect(Number.isInteger(o.w) && Number.isInteger(o.h)).toBe(true);
      expect(o.w).toBeGreaterThan(0);
      expect(o.h).toBeGreaterThan(0);
      // Untenkante + rechte Kante: Nebel-/Rausch-Segmente bis 8 px, Torf-/
      // Pfuetzen-Ellipsen bis 15 % der Breite ue die Kante (Moor laeuft
      // absichtlich weiter als das Bild; Canvas clippt unsichtbar). Kriterium
      // bleibt Ganzzahligkeit + kein sichtbarer Off-Canvas-Kasten.
      expect(o.x + o.w).toBeLessThanOrEqual(640 + 96);
    }
  });

  it("alle Fuellfarben sind Paletten-Hex (#rrggbb aus PAL)", () => {
    const ops = collect(640, 360);
    const palSet = new Set(PAL.map((p) => "#" + p.toString(16).padStart(6, "0")));
    const fills = new Set(ops.map((o) => o.fill));
    expect(fills.size).toBeGreaterThan(5);
    for (const f of fills) expect(palSet.has(f), f).toBe(true);
  });

  it("deterministisch: gleicher Seed = identische Ops (Sterne/Baeume/Rauschen)", () => {
    const a = collect(640, 360).map((o) => `${o.x},${o.y},${o.w},${o.h},${o.fill},${o.alpha}`);
    const b = collect(640, 360).map((o) => `${o.x},${o.y},${o.w},${o.h},${o.fill},${o.alpha}`);
    expect(a).toEqual(b);
    expect(MOOR_NIGHT_SEED).toBe(0x1a7f3c); // fixer Seed, kein Zufall
  });

  it("warm/kuehl-Verteilung im Draw: warme Pool-Fills vorhanden, kuehle Himmel-Fills dominieren oben", () => {
    const ops = collect(640, 360);
    const hexOf = (f: string) => Number.parseInt(f.slice(1), 16);
    const warm = ops.filter((o) => (hexOf(o.fill) & 255) < ((hexOf(o.fill) >> 16) & 255));
    const cool = ops.filter((o) => (hexOf(o.fill) & 255) > ((hexOf(o.fill) >> 16) & 255));
    expect(warm.length).toBeGreaterThan(0); // Laterne/Lichtpool vorhanden
    expect(cool.length).toBeGreaterThan(warm.length); // Nacht dominiert (ZIELBILD ~2:1)
  });
});
