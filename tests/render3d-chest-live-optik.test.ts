/**
 * Gepinnter Test der Lane m11-render3d-chest-live-optik (K3).
 *
 * Vertrag (VOR der Messung festgelegt, K1-Befund als Fixture):
 *  - K1-Vorher (Probe scripts/m11-chest-live-optik-probe.mjs, JSON
 *    ~/games/.evidence/m11-render3d-chest-live-optik/vorher/, Renderer Mesa
 *    Intel RPL-S): Truhen-Kern und Deckelfläche sitzen auf 216,9/255 = 0,85
 *    (= 255 × NIGHT_EXPOSURE 0,85), p95 = p99 = 216,9 — der Exposure-Deckel
 *    hat den Gradienten gelöscht (AD „weich/flächig"). Ganzbild Luma-Max 238,
 *    Anteil > 250 = 0,00 %; post=0 liefert 255.
 *  - Fix: reward-/szenengebundenes Band in post.ts (REWARD_BAND) — nur im
 *    Reward-Fenster (Truhe offen/Öffnungs-Glow) und nur im px-runden Band um
 *    die projizierte Truhe.
 *
 * Gepinnt wird:
 *  1. Truhen-Kern/Rim: im Band erreicht der geklemmte Kern (0,85) den
 *     Weißpunkt 255, die Deckelfläche (0,70) wird sichtbar angehoben, bleibt
 *     aber unter 250 (kein strukturloses Weißfeld) — der Gradient Kern >
 *     Deckel > Korpus bleibt monoton (Rim/Kontur lesbar).
 *  2. Globale Gates unverändert: mask = 0 ⇒ Farbe BITGLEICH (auch für
 *     Standard-/Boss-Frame-Farben), Maske ausserhalb des Radius = 0,
 *     on = 0 ⇒ Maske 0; das Band ist luma-erhaltend um den Pivot und ändert
 *     weder Exposure noch Weißpunkt der Gesamtkette (COMPOSITE_FRAG-Pins:
 *     Band NACH den Desaturierungs-/Exposure-Termen, VOR der Körnung).
 *  3. Reward-Fenster: nur offene Truhe/Öffnungs-Glow ist aktiv; geparkte
 *     Slots (Skala 0), geschlossene Truhen und fremde Frames liefern keine
 *     Instanz ⇒ on = 0 ⇒ bitgleich.
 */
import { describe, expect, it } from "vitest";
import {
  COMPOSITE_FRAG,
  GRADE_KNEE_HI,
  postTimeHook,
  REWARD_BAND,
  rewardBandColor,
  rewardBandMask,
  rewardBandView,
  rewardWindowInstance,
} from "../src/render3d/post";

/** K1-Fixture: Truhen-Kern/Deckel im Live-Frame (8-bit Luma, s. Header). */
const K1 = {
  exposure: 0.85, // NIGHT_EXPOSURE (255 × 0,85 = 216,75 → 216/217 gemessen)
  coreLuma: 216.9 / 255,
  lidLuma: 0.7, // Deckelfläche (hell, aber unter der Klemme)
  bodyLuma: 0.5, // Korpusfront
  liveMax: 238.3 / 255, // Ganzbild-Maximum vor dem Fix (0 % > 250)
};

const to255 = (v: number) => Math.round(v * 255);
const luma = (c: readonly [number, number, number]) => 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2];

describe("chest-live-optik: Kern/Rim im Reward-Band (Truhen-Frame)", () => {
  it("K1-Fixture: die Klemme sitzt bei 255 x 0,85 (Kern = Deckel = 216,9)", () => {
    expect(to255(K1.coreLuma)).toBeGreaterThanOrEqual(216);
    expect(to255(K1.coreLuma)).toBeLessThanOrEqual(217);
    // Vorher erreichte der Live-Frame den Weißpunkt NICHT.
    expect(to255(K1.liveMax)).toBeLessThan(250);
  });

  it("Kern erreicht im Band den Weißpunkt (>= 250, kein Deckel mehr)", () => {
    const core = rewardBandColor([K1.coreLuma, K1.coreLuma, K1.coreLuma], 1);
    expect(to255(luma(core))).toBeGreaterThanOrEqual(250);
    expect(to255(luma(core))).toBeLessThanOrEqual(255);
  });

  it("Deckelfläche wird angehoben, bleibt aber unter 250 (kein Weißfeld)", () => {
    const before = to255(K1.lidLuma);
    const lid = rewardBandColor([K1.lidLuma, K1.lidLuma, K1.lidLuma], 1);
    const after = to255(luma(lid));
    expect(after).toBeGreaterThan(before);
    expect(after).toBeLessThan(250);
  });

  it("Gradient Kern > Deckel > Korpus bleibt monoton (Rim/Kontur lesbar)", () => {
    const core = luma(rewardBandColor([K1.coreLuma, K1.coreLuma, K1.coreLuma], 1));
    const lid = luma(rewardBandColor([K1.lidLuma, K1.lidLuma, K1.lidLuma], 1));
    const body = luma(rewardBandColor([K1.bodyLuma, K1.bodyLuma, K1.bodyLuma], 1));
    expect(core).toBeGreaterThan(lid);
    expect(lid).toBeGreaterThan(body);
    // Der Korpus wird ABGEDUNKELT (Kontrast statt Wasch), bleibt aber > 0.
    expect(body).toBeLessThan(K1.bodyLuma);
    expect(body).toBeGreaterThan(0);
  });

  it("Rim-Kante (heller als der Kern) bleibt der hellste Punkt und clippt nicht ins Negative", () => {
    const rim = rewardBandColor([1, 1, 1], 1);
    expect(rim.every((c) => c === 1)).toBe(true);
    const clipped = rewardBandColor([1, 0.98, 0.95], 1);
    expect(clipped.every((c) => c >= 0 && c <= 1)).toBe(true);
  });

  it("Hue bleibt (luma-erhaltender Kanal-Gain): warmes Truhenholz bleibt warm", () => {
    const wood: [number, number, number] = [0.62, 0.40, 0.24];
    const out = rewardBandColor(wood, 1);
    expect(out[0]).toBeGreaterThan(out[1]);
    expect(out[1]).toBeGreaterThan(out[2]);
  });
});

describe("chest-live-optik: globale Gates unverändert (Maskierung)", () => {
  const colors: [number, number, number][] = [
    [0, 0, 0],
    [0.05, 0.05, 0.06],
    [0.42, 0.31, 0.22], // Moorboden
    [0.5, 0.62, 0.78], // Boss-/Mond-Kühlfarbe
    [0.91, 0.86, 0.7], // Laternen-Glut
    [1, 1, 1],
  ];

  it("mask = 0 liefert JEDE Farbe bitgleich (Standard-/Boss-Frame)", () => {
    for (const c of colors) {
      expect(rewardBandColor(c, 0)).toEqual(c);
    }
  });

  it("Maske ist ausserhalb des Radius exakt 0 und nur mit on > 0 aktiv", () => {
    expect(rewardBandMask(0, 0.05, 1)).toBe(1);
    expect(rewardBandMask(0.05, 0.05, 1)).toBe(0);
    expect(rewardBandMask(0.2, 0.05, 1)).toBe(0);
    expect(rewardBandMask(0, 0.05, 0)).toBe(0);
    expect(rewardBandMask(0, 0, 1)).toBe(0);
    // Weicher Rand: monoton fallend zwischen innerer Kante und Radius.
    const inner = 0.05 * (1 - REWARD_BAND.softEdge);
    const mid = rewardBandMask((inner + 0.05) / 2, 0.05, 1);
    expect(mid).toBeGreaterThan(0);
    expect(mid).toBeLessThan(1);
  });

  it("Teilmaske skaliert den Effekt (kein Sprung am Rand, keine Überschreitung)", () => {
    const c: [number, number, number] = [0.85, 0.85, 0.85];
    const half = rewardBandColor(c, 0.5);
    const full = rewardBandColor(c, 1);
    expect(luma(half)).toBeGreaterThan(luma(c));
    expect(luma(half)).toBeLessThan(luma(full));
    expect(rewardBandColor(c, 2).every((v) => v <= 1)).toBe(true);
  });

  it("Kontrast-Pivot: Pixel am Pivot bleiben unverändert (luma-erhaltend)", () => {
    const pivot = REWARD_BAND.pivot;
    const c: [number, number, number] = [pivot, pivot, pivot];
    const out = rewardBandColor(c, 1);
    expect(Math.abs(luma(out) - pivot)).toBeLessThan(1e-9);
  });
});

describe("chest-live-optik: Reward-Fenster (nur offene Truhe/Glow)", () => {
  /** Instanzmatrix (16 floats) einer Bühnen-Instanz mit Skala s (Y-Rotation 180°). */
  const inst = (sx: number, sy: number, glow: number, cell: number, i: number, count = 2) => {
    const m = new Array(count * 16).fill(0);
    const o = i * 16;
    m[o] = -sx; // 180°-Drehung um Y (chest.ts yRot) → X-Achse negativ
    m[o + 5] = sy;
    m[o + 10] = -sx;
    m[o + 15] = 1;
    const d = new Array(count * 2).fill(0);
    d[i * 2] = cell;
    d[i * 2 + 1] = glow;
    return { m, d };
  };

  it("ohne aData-Attribut NIE ein Band (fail-closed, kein Dauerband)", () => {
    const { m } = inst(0.8, 0.8, 0.9, 1, 0);
    expect(rewardWindowInstance(2, m, null)).toBeNull();
  });

  it("geparkte Slots (Skala 0) sind nie eine Reward-Instanz", () => {
    const { m, d } = inst(0, 0, 0.9, 1, 0);
    expect(rewardWindowInstance(2, m, d)).toBeNull();
  });

  it("geschlossene Truhe ohne Glow = kein Band (Dauerband ausgeschlossen)", () => {
    const { m, d } = inst(0.8, 0.8, 0, 0, 0);
    expect(rewardWindowInstance(2, m, d)).toBeNull();
  });

  it("180°-gedrehte Instanz mit offener Zelle ist aktiv (Vorzeichen-Falle)", () => {
    const { m, d } = inst(0.8, 0.8, 0, 1, 0);
    expect(rewardWindowInstance(2, m, d)).toEqual({ index: 0, glow: 0.001 });
  });

  it("Öffnungs-Glow aktiviert das Band und die stärkste Glut gewinnt", () => {
    const count = 2;
    const m = new Array(count * 16).fill(0);
    const d = new Array(count * 2).fill(0);
    for (let i = 0; i < count; i++) {
      const o = i * 16;
      m[o] = -0.8;
      m[o + 5] = 0.8;
      m[o + 10] = -0.8;
      m[o + 15] = 1;
    }
    d[0] = 0;
    d[1] = 0.4; // Slot 0: Glow, noch geschlossen
    d[2] = 0;
    d[3] = 0.72; // Slot 1: stärkerer Öffnungs-Glow
    const found = rewardWindowInstance(count, m, d);
    expect(found?.index).toBe(1);
    expect(found?.glow).toBeCloseTo(0.72, 6);
  });
});

describe("chest-live-optik: Shader-Integration und Beleg-Hook", () => {
  it("COMPOSITE_FRAG enthält das Band mit den gepinnten Konstanten und der on-Maske", () => {
    expect(COMPOSITE_FRAG).toContain("uniform float uRewardOn;");
    expect(COMPOSITE_FRAG).toContain("uniform vec2 uRewardCenter;");
    expect(COMPOSITE_FRAG).toContain("uniform float uRewardRadius;");
    expect(COMPOSITE_FRAG).toContain(REWARD_BAND.contrast.toFixed(2));
    expect(COMPOSITE_FRAG).toContain(REWARD_BAND.headroom.toFixed(2));
    expect(COMPOSITE_FRAG).toContain("* uRewardOn");
    expect(COMPOSITE_FRAG).toContain("color = mix(color, rbCol, rbMask);");
  });

  it("Band liegt NACH Exposure/Split und VOR der Körnung (keine globalen Terme verändert)", () => {
    const iExposure = COMPOSITE_FRAG.indexOf("color *= mix(vec3(1.0), vec3(uExposure)");
    const iSplit = COMPOSITE_FRAG.indexOf("uSplitWarm, stWarmK");
    const iBand = COMPOSITE_FRAG.indexOf("float rbD = length(");
    const iGrain = COMPOSITE_FRAG.indexOf("float g = (hash12(");
    expect(iExposure).toBeGreaterThan(-1);
    expect(iSplit).toBeGreaterThan(iExposure);
    expect(iBand).toBeGreaterThan(iSplit);
    expect(iGrain).toBeGreaterThan(iBand);
    // Grade/Exposure/Weißpunkt-Konstanten unberührt.
    expect(GRADE_KNEE_HI).toBe(0.95);
  });

  it("Shader-Formel ist gepinnt (kein Drift zwischen TS-Spiegel und GLSL)", () => {
    // Reviewer major 1: die Konstanten allein reichen nicht — die Mechanik
    // (Rand, Gain-Clamp, Mix) muss ebenfalls im Shader stehen, sonst bleibt
    // die Suite grün, während der Shader etwas anderes tut.
    const inner = (1 - REWARD_BAND.softEdge).toFixed(2);
    expect(COMPOSITE_FRAG).toContain(`float rbInner = uRewardRadius * ${inner};`);
    expect(COMPOSITE_FRAG).toContain(
      `clamp(rbTarget / max(rbL, ${REWARD_BAND.lumaEps.toFixed(4)}), 0.0, ${REWARD_BAND.gainMax.toFixed(1)})`,
    );
    expect(COMPOSITE_FRAG).toContain("(1.0 - smoothstep(rbInner, uRewardRadius, rbD)) * uRewardOn");
    expect(COMPOSITE_FRAG).toContain("color = mix(color, rbCol, rbMask);");
    // Kein Kopfraum mehr (AD-Runde 1: harte 1–2 px Weisskante).
    expect(REWARD_BAND.headroom).toBe(0);
  });

  it("Beleg-Hook: Reward-Felder + Laufzeit-Schalter für den A/B-Beleg", () => {
    expect(postTimeHook).toHaveProperty("rewardOn");
    expect(postTimeHook).toHaveProperty("rewardRadius");
    expect(postTimeHook).toHaveProperty("rewardCenterX");
    expect(postTimeHook).toHaveProperty("setRewardBandEnabled");
  });
});

describe("chest-live-optik: Band-Platzierung (rewardBandView, Reviewer major 2)", () => {
  /** 8 NDC-Ecken eines Rechtecks um (cxNdc, cyNdc) mit Halbausdehnung (hx, hy). */
  const box = (cxNdc: number, cyNdc: number, hx: number, hy: number, z = 0.5) => {
    const out = new Array<number>(24).fill(0);
    for (let i = 0; i < 8; i++) {
      out[i * 3] = cxNdc + (i & 1 ? hx : -hx);
      out[i * 3 + 1] = cyNdc + (i & 2 ? hy : -hy);
      out[i * 3 + 2] = z;
    }
    return out;
  };

  it("Mitte = Box-Mitte, Radius = halbe Hoehe x radiusScale (16:9)", () => {
    // hx 0,05 NDC = 0,025 UV x 0,5625 = 0,014 < hy 0,04 NDC = 0,02 UV.
    const v = rewardBandView(box(0, 0, 0.05, 0.04), 8, 720 / 1280);
    expect(v.on).toBe(1);
    expect(v.cx).toBeCloseTo(0.5, 6);
    // NDC 0 -> UV 0,5; hy 0,04 NDC = 0,02 UV.
    expect(v.cy).toBeCloseTo(0.5, 6);
    expect(v.radius).toBeCloseTo(0.02 * REWARD_BAND.radiusScale, 6);
  });

  it("Breite gewinnt bei flacher Box (Seitenverhaeltnis-Korrektur)", () => {
    const v = rewardBandView(box(0, 0, 0.2, 0.01), 8, 720 / 1280);
    // hx 0,2 NDC = 0,1 UV * (720/1280) = 0,05625 UV-y -> groesser als 0,005.
    expect(v.radius).toBeCloseTo(0.1 * (720 / 1280) * REWARD_BAND.radiusScale, 6);
  });

  it("hinter der Kamera / ausserhalb des Clip-Volumens => on 0, Radius 0", () => {
    const behind = box(0, 0, 0.1, 0.05, 1.4);
    const v = rewardBandView(behind, 8, 720 / 1280);
    expect(v.on).toBe(0);
    expect(v.radius).toBe(0);
  });

  it("weit ausserhalb des Bildes => on 0 (kein Band am Bildrand)", () => {
    const v = rewardBandView(box(6, 0, 0.1, 0.05), 8, 720 / 1280);
    expect(v.on).toBe(0);
    expect(v.radius).toBe(0);
  });

  it("extreme Naehe wird auf maxRadiusUv geklemmt", () => {
    const v = rewardBandView(box(0, 0, 0.9, 0.9), 8, 720 / 1280);
    expect(v.on).toBe(1);
    expect(v.radius).toBe(REWARD_BAND.maxRadiusUv);
  });
});
