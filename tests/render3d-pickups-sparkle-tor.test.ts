/**
 * Tests Lane m11-render3d-pickups-sparkle-tor (K3): pinnt das NEUE Sparkle-Tor
 * (gebundene Differenz am projizierten Gem-Anker) und die Messgrenzen.
 *
 * Belege: ~/games/.evidence/m11-render3d-pickups-sparkle-tor/probe-nachher.json
 * (ON 10/10 erkannt, OFF 0/3, Baseline-FP 1/10) + probe-vorher.json (altes
 * Farbtor TOL 56: 0 Sparkle-Treffer, weil das warm-getönte candleWhite
 * (255,255,189) innerhalb TOL 56 von boneLight liegt und im Körper-Bucket
 * verschwindet).
 *
 * Rezept-Muss: pickups.ts bleibt unverändert (Sparkle GENAU 1 px, candleWhite,
 * ~30 % Duty) — die Source-Pins unten schützen das und die Geometrie-Annahme
 * des Tors (Sparkle-Texel y=5 vs. Körper ab y=8 in der 32²-Zelle).
 */
import { describe, expect, it } from "vitest";
// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt fs bereit.
import { readFileSync } from "node:fs";
// @ts-ignore — .mjs ohne Declaration (Probe-Helfer; Verträge hier gepinnt).
import {
  DETECT, LIMITS, blinkPhase, colorGate, detectSparkle, diffStats, fract, sparklePhase,
  // @ts-expect-error – reines JS-Messskript, keine d.ts; Import muss nebeneffektfrei sein
} from "../scripts/m11-pickups-sparkle-tor.mjs";

const PICKUPS_SRC = readFileSync(new URL("../src/render3d/pickups.ts", import.meta.url), "utf8");

// Palette-Ausschnitt für colorGate (Spiegel src/palette.ts, nur die Rollen,
// die das alte Tor benutzt: Körper = bone/boneLight/amber/crimson/hotRed,
// Sparkle = candleWhite/lanternWhite).
const PAL = {
  idx: {
    10: "b8c4c2", 11: "d9ddcd", 12: "f2edd8", 13: "fff8e6",
    20: "ffb84d", 24: "7a1f2e", 25: "b8303f", 26: "e4574d",
  },
  name: { bone: 10, boneLight: 11, candleWhite: 12, lanternWhite: 13, amber: 20, blood: 24, crimson: 25, hotRed: 26 },
};

type Rgb = [number, number, number];
const BG: Rgb = [40, 30, 20];
const BODY: Rgb = [191, 9, 13]; // candleWhite-Renderfarbe des crimson-Körpers (Beleg-Diff)
const HOT: Rgb = [255, 32, 20];
const SPARKLE: Rgb = [255, 255, 189]; // candleWhite nach warmem Lantern-Toon-Tint

function img(w: number, h: number, fill: Rgb): Uint8Array {
  const a = new Uint8Array(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    a[i * 4] = fill[0]; a[i * 4 + 1] = fill[1]; a[i * 4 + 2] = fill[2]; a[i * 4 + 3] = 255;
  }
  return a;
}

function put(a: Uint8Array, w: number, x: number, y: number, c: Rgb): void {
  const i = (y * w + x) * 4;
  a[i] = c[0]; a[i + 1] = c[1]; a[i + 2] = c[2]; a[i + 3] = 255;
}

/** Gem-Körper (rot-dominant) Zeilen 10..20; `sparkleY` = Zeile des weißen Texels. */
function gemPair(w: number, h: number, sparkleY: number | null): { withGem: Uint8Array; without: Uint8Array } {
  const without = img(w, h, BG);
  const withGem = img(w, h, BG);
  for (let y = 10; y <= 20; y++) {
    const half = Math.min(5, 1 + Math.floor((y - 10) * 0.6) + (y > 16 ? 20 - y : 0));
    for (let x = 10 - half; x <= 10 + half; x++) put(withGem, w, x, y, y < 14 ? HOT : BODY);
  }
  if (sparkleY != null) put(withGem, w, 10, sparkleY, SPARKLE);
  return { withGem, without };
}

describe("FROZEN Messgrenzen (K1/K2 Skript-Kopf)", () => {
  it("Abnahme-Grenzen sind fixiert: >=9/10 ON-Samples erkannt, <=1/10 Baseline-FP", () => {
    expect(LIMITS.minDetect).toBe(9);
    expect(LIMITS.maxBaselineFp).toBe(1);
    expect(LIMITS.samplesOn).toBe(10);
    expect(LIMITS.colorTol).toBe(56); // altes Tor, unverändert nachgebaut
    expect(DETECT.gapRows).toBe(2); // Rezept: Sparkle y=5, Körper ab y=8
  });

  it("Blink-Phase = Shader-Zeile fract(uTime*1.5 + x*3.7 + z*2.9)", () => {
    expect(fract(-0.25)).toBeCloseTo(0.75, 12);
    expect(blinkPhase(2.18, 65.438, 64.625)).toBeCloseTo(
      fract(2.18 * 1.5 + 65.438 * 3.7 + 64.625 * 2.9), 12,
    );
    // Sparkle-Phase liegt am TEXEL (8.5/32), nicht an der Gem-Mitte.
    const h = 0.7975;
    const lx = (8.5 / 32 - 0.5) * h;
    expect(sparklePhase(2.18, 65.625, 64.625, h)).toBeCloseTo(blinkPhase(2.18, 65.625 + lx, 64.625), 12);
  });
});

describe("detectSparkle — Tor-Semantik (gebundene Differenz)", () => {
  const W = 32, H = 32;

  it("Sparkle-Texel über dem Körper -> erkannt, bodyTop/Sparkle-Box belegt", () => {
    const { withGem, without } = gemPair(W, H, 5);
    const r = detectSparkle(withGem, without, W, H);
    expect(r.detected).toBe(true);
    expect(r.reason).toBe("sparkle");
    expect(r.bodyTop).toBe(10);
    expect(r.aboveBodyPx).toBe(1);
    expect(r.sparkleBox).toEqual([10, 5, 10, 5]);
  });

  it("Grenzfall: Sparkle genau bodyTop-2 (Gap erfüllt) -> erkannt", () => {
    const { withGem, without } = gemPair(W, H, 8);
    expect(detectSparkle(withGem, without, W, H).detected).toBe(true);
  });

  it("Grenzfall: Sparkle in der Lücke (bodyTop-1) -> NICHT erkannt", () => {
    const { withGem, without } = gemPair(W, H, 9);
    const r = detectSparkle(withGem, without, W, H);
    expect(r.detected).toBe(false);
    expect(r.reason).toBe("no-sparkle");
  });

  it("kein Sparkle (Blink OFF / Körper allein) -> NICHT erkannt", () => {
    const { withGem, without } = gemPair(W, H, null);
    const r = detectSparkle(withGem, without, W, H);
    expect(r.detected).toBe(false);
    expect(r.bodyTop).toBe(10);
  });

  it("weißes Pixel OHNE roten Körper -> NICHT erkannt (kein Gem)", () => {
    const without = img(W, H, BG);
    const withGem = img(W, H, BG);
    put(withGem, W, 10, 5, SPARKLE);
    const r = detectSparkle(withGem, without, W, H);
    expect(r.detected).toBe(false);
    expect(r.reason).toBe("no-body");
  });

  it("identische Frames (Gem versteckt) -> no-diff", () => {
    const a = img(W, H, BG);
    const r = detectSparkle(a, img(W, H, BG), W, H);
    expect(r.detected).toBe(false);
    expect(r.reason).toBe("no-diff");
    expect(r.diffPx).toBe(0);
  });

  it("Region begrenzt die Suche (Anker-Fenster außerhalb -> no-diff)", () => {
    const { withGem, without } = gemPair(W, H, 5);
    const r = detectSparkle(withGem, without, W, H, [24, 24, 31, 31]);
    expect(r.detected).toBe(false);
    expect(r.reason).toBe("no-diff");
  });
});

describe("diffStats — Freeze-Beleg (Hintergrund bitgleich)", () => {
  it("nur der Gem-Bereich differiert, bbox + Weiß-Anteil stimmen", () => {
    const W = 32, H = 32;
    const { withGem, without } = gemPair(W, H, 5);
    const d = diffStats(withGem, without, W, H);
    expect(d.box).toEqual([5, 5, 15, 20]);
    expect(d.top.some((t: { rgb: number[] }) => t.rgb.join(",") === SPARKLE.join(","))).toBe(true);
  });
});

describe("ALTER Farbtor-Versuch (K1-Root-Cause, Beleg)", () => {
  it("warm-getöntes candleWhite zählt als KÖRPER (boneLight, TOL 56) — Sparkle-Bucket bleibt 0", () => {
    const W = 100, H = 100;
    const a = img(W, H, BG);
    put(a, W, 60, 40, SPARKLE); // im West-Band (x >= 55, y >= 35)
    const r = colorGate(a, W, H, PAL);
    expect(r.body).toBe(1);
    expect(r.sparkle).toBe(0);
  });

  it("Sparkle-Bucket ist strukturell unerreichbar: candleWhite/lanternWhite (±TOL) ⊂ boneLight (±TOL)", () => {
    // Root-Cause des 0-Treffer-Befunds: boneLight (d9ddcd) ist die erste
    // Körperfarbe im Filter; jeder Pixel, der ±56 um candleWhite
    // (f2edd8) ODER lanternWhite (fff8e6) liegt, liegt auch ±56 um boneLight.
    // Damit wird der Sparkle-Zweig nie erreicht — per Konstruktion, nicht per
    // Zufall (belegt in probe-vorher.json: 0 Sparkle-Pixel in 13 Samples).
    const tol = LIMITS.colorTol;
    const boneLight = { r: 0xd9, g: 0xdd, b: 0xcd };
    const sparkleColors = [{ r: 0xf2, g: 0xed, b: 0xd8 }, { r: 0xff, g: 0xf8, b: 0xe6 }];
    for (const c of sparkleColors) {
      for (const ch of ["r", "g", "b"] as const) {
        for (let p = 0; p <= 255; p++) {
          if (Math.abs(p - c[ch]) > tol) continue;
          expect(Math.abs(p - boneLight[ch])).toBeLessThanOrEqual(tol);
        }
      }
    }
  });
});

describe("Rezept-Muss (pickups.ts unverändert, Tor-Geometrie passt zur Quelle)", () => {
  it("Sparkle GENAU 1 px an (8, 5) in der 32²-Zelle, candleWhite", () => {
    expect(PICKUPS_SRC).toContain("P(8, 5, sparkle)");
    expect(PICKUPS_SRC).toContain("export const PICKUP_CELL = 32");
    expect(PICKUPS_SRC).toContain("// klein: bone/boneLight + candleWhite-Sparkle (Rezept Stufe 1)");
  });

  it("Duty ~30 %: Shader-Discard step(0.7, fract(uTime*1.5 + …)) + candleWhite-Erkennung", () => {
    expect(PICKUPS_SRC).toContain("float sparkle = step(0.94, c.r) * step(0.8, c.b);");
    expect(PICKUPS_SRC).toContain("float blink = step(0.7, fract(uTime * 1.5 + vWorld.x * 3.7 + vWorld.z * 2.9));");
    // Vertragsänderung (Lane m11-render3d-pickups-herz-optik K3, #34617): die
    // Herz-Zelle (3) ist vom Sparkle-Discard AUSGENOMMEN, weil ihr Rim-Glint
    // (lanternWhite, r=1.0/b=0.90) sonst in ~70 % der Frames verworfen wurde
    // und als 1-Texel-Loch im Lappen las. Duty-Regel gilt unverändert für die
    // Gem-Zellen 0..2 + Elite 4.
    expect(PICKUPS_SRC).toContain(
      "if (cell != ${PICKUP_CELL_HEART}.0 && sparkle > 0.5 && blink < 0.5) discard;",
    );
  });

  it("PICKUP_CELL/Textur: 5 Zellen à 32² (Zell-x des Sparkle-Texels = 8.5/32)", () => {
    expect(PICKUPS_SRC).toContain("export const PICKUP_CELLS = 5");
    expect(PICKUPS_SRC).toContain("const top = 8; // Körper beginnt unter dem Sparkle-Freiraum");
  });
});
