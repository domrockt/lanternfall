/**
 * tests/render3d-scene-nacht-ton.test.ts — Lane m11-render3d-scene-nacht-ton (K4).
 *
 * Guard-Pins für die Muss-Fixes 1+2 der Folgeabnahme (docs/lanes/m11-scene-
 * folgeabnahme.md, FAIL R2: „Boden Taggrün" / „Held nicht lesbar, Dither-
 * Schachbrett am Poolrand"). Canvas-Stub-Muster tests/render3d-scene-abnahme.
 * test.ts — THREE-Objekte werden nur gebaut, nicht gerendert:
 *   (a) Muss 1 Tint-Werte: BIOME_TINTS (terrain.ts) auf Moor-Nacht (PAL 29/28),
 *       Hemisphere-Sky/Boden angeglichen (eine Stufe dunkler + Moor-Bounce),
 *       MOOR_MARSH_NIGHT = PAL 29 (uMoorMarsh-Bind in lights.ts),
 *   (b) Muss 2 Glow-Decal weicher: GLOW_INNER_ALPHA 0,72 (Kern-Band-Alpha),
 *       GLOW_DITHER_SEAM 0,9 (schmaler Dither-Saum) — sichtbar im DataTexture-
 *       Alpha-Set (nur 4 Bänder, max. 0,72·255 = 184 statt 255),
 *   (c) Muss 2 Render-Order: Held (5, transparente Pass) ÜBER Glow-Decal (3)
 *       und Laternen-Körper (4) — HERO_RENDER_ORDER > beide.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import * as THREE from "three";
import { PAL, C } from "../src/palette";
import { BIOME_TINTS } from "../src/render3d/terrain";
import {
  BIOME_GROUND,
  BIOME_SKY,
  GLOW_DITHER_SEAM,
  GLOW_INNER_ALPHA,
  LightsRig,
  makeLanternGlowTexture,
  MOOR_MARSH_NIGHT,
} from "../src/render3d/lights";
import {
  HERO_RECIPES,
  HERO_RENDER_ORDER,
  HeroBillboard,
  heroSheetFromRecipe,
  type HeroSheetImg,
} from "../src/render3d/hero";

beforeAll(() => {
  const ctx2d = {
    createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }),
    putImageData: () => {},
    createRadialGradient: () => ({ addColorStop: () => {} }),
    fillRect: () => {},
  };
  const fakeCanvas = () => ({
    width: 0,
    height: 0,
    getContext: (type: string) => (type === "2d" ? ctx2d : null),
  });
  vi.stubGlobal("document", {
    createElement: (tag: string) => (tag === "canvas" ? fakeCanvas() : {}),
  });
});

afterAll(() => {
  vi.unstubAllGlobals();
});

describe("Muss 1: Moor-Nacht-Tints (K2)", () => {
  it("BIOME_TINTS [moor, heide, stein] = mossDark/mossNight/fogBlue — kein Taggrün (PAL 30/31 raus)", () => {
    expect([...BIOME_TINTS]).toEqual([PAL[29], PAL[28], PAL[6]]);
    // Tag-Moor explizit raus:
    expect(BIOME_TINTS).not.toContain(PAL[30]); // marsh
    expect(BIOME_TINTS).not.toContain(PAL[31]); // marshLight
  });

  it("Moor-Tint ~×0,6 Helligkeit gegen das alte marsh (PAL 29 vs. PAL 30, PAL 28 vs. PAL 31)", () => {
    const lum = (c: number) => ((c >> 16) & 0xff) * 0.3 + ((c >> 8) & 0xff) * 0.6 + (c & 0xff) * 0.1;
    expect(lum(BIOME_TINTS[0])).toBeLessThan(lum(PAL[30]) * 0.75); // 50 vs. 79
    expect(lum(BIOME_TINTS[1])).toBeLessThan(lum(PAL[31]) * 0.5); // 34 vs. 133
  });

  it("Hemisphere-Sky eine Stufe dunkler, Boden-Tint mit Moor-Bounce (angleichen)", () => {
    expect([...BIOME_SKY]).toEqual([PAL[3], PAL[4], PAL[2]]); // nightMid/nightSlate/night
    expect([...BIOME_GROUND]).toEqual([PAL[28], PAL[2], PAL[1]]); // mossNight/night/nightDeep
  });

  it("MOOR_MARSH_NIGHT = PAL 29 (mossDark) — uMoorMarsh-Bind zieht den WorldField-Bandrand-Tint auf Moor-Nacht", () => {
    expect(MOOR_MARSH_NIGHT).toBe(PAL[29]);
    expect(MOOR_MARSH_NIGHT).not.toBe(PAL[30]);
  });

  it("LightsRig.setBiome mischt die neuen Tints in hemi (moor-Zone → nightMid/mossNight)", () => {
    const scene = new THREE.Scene();
    const rig = new LightsRig(scene);
    rig.setBiome([1, 0, 0]); // reine moor-Zone
    // Erwartung über denselben Color-Pfad gebaut (Color-Management-neutral):
    const expSky = new THREE.Color().setRGB(
      ((PAL[3] >> 16) & 255) / 255, ((PAL[3] >> 8) & 255) / 255, (PAL[3] & 255) / 255,
    );
    const expGround = new THREE.Color().setRGB(
      ((PAL[28] >> 16) & 255) / 255, ((PAL[28] >> 8) & 255) / 255, (PAL[28] & 255) / 255,
    );
    expect(rig.hemi.color.getHex()).toBe(expSky.getHex()); // nightMid (vorher nightSlate)
    expect(rig.hemi.groundColor.getHex()).toBe(expGround.getHex()); // mossNight (vorher night)
  });
});

describe("Muss 2: Glow-Decal weicher (K3)", () => {
  it("Pins: GLOW_INNER_ALPHA 0,72, GLOW_DITHER_SEAM 0,9", () => {
    expect(GLOW_INNER_ALPHA).toBe(0.72);
    expect(GLOW_DITHER_SEAM).toBe(0.9);
  });

  it("Glow-Textur: Alpha nur 4 Bänder × 0,72 — Kern max. 184 statt 255 (Innen-Alpha gedeckelt)", () => {
    const tex = makeLanternGlowTexture();
    const data = tex.image.data as Uint8Array;
    const alphas = new Set<number>();
    for (let i = 3; i < data.length; i += 4) {
      if (data[i] > 0) alphas.add(data[i]);
    }
    expect([...alphas].sort((a, b) => a - b)).toEqual([
      Math.round(0.72 * 0.25 * 255), // 46
      Math.round(0.72 * 0.5 * 255), // 92
      Math.round(0.72 * 0.75 * 255), // 138
      Math.round(0.72 * 255), // 184 — Kern, vorher 255
    ]);
  });

  it("Dither-Schachbrett nur im schmalen Saum (q−band > 0,9): Band-Belegung wie Geo-Mix", () => {
    // Kreisoringe: Band b deckt a ∈ [b/4,(b+1)/4) → Fläche (1-t)²-Differenzen
    // [0,4375, 0,3125, 0,1875, 0,0625]; Dither hebt je NUR den äußeren
    // (1−seam)-Anteil des Rings (und davon die Hälfte, Schachbrett) ins nächste
    // Band. seam 0,9: Band1 ≈ 0,3125 + 0,019 = 0,33; seam 0,65 (alt): ≈ 0,382.
    // Pins trennen sauber: Band0 > 0,40 (alt 0,368) und Band1 < 0,36 (alt 0,382).
    const tex = makeLanternGlowTexture();
    const data = tex.image.data as Uint8Array;
    const count = new Map<number, number>();
    let total = 0;
    for (let i = 3; i < data.length; i += 4) {
      if (data[i] > 0) {
        count.set(data[i], (count.get(data[i]) ?? 0) + 1);
        total++;
      }
    }
    const bandPct = (a: number) => (count.get(a) ?? 0) / total;
    expect(bandPct(Math.round(0.72 * 0.25 * 255))).toBeGreaterThan(0.4); // 0,418 bei seam 0,9
    expect(bandPct(Math.round(0.72 * 0.5 * 255))).toBeLessThan(0.36); // 0,327 bei seam 0,9
  });
});

describe("Muss 2: Render-Order Held über dem Licht-Decal (K3)", () => {
  it("HeroBillboard: transparente Pass + HERO_RENDER_ORDER 5 (über Glow 3 und Körper 4)", () => {
    const scene = new THREE.Scene();
    const rig = new LightsRig(scene);
    // Synthetisches 8×8-Sheet (64², Zelle 8², alle opak) — Rezept-Vertrag prüft Layout.
    const img: HeroSheetImg = {
      w: 64,
      h: 64,
      data: new Uint8ClampedArray(64 * 64 * 4).fill(255),
    };
    const sheet = heroSheetFromRecipe("kael", HERO_RECIPES.kael, img);
    const hero = new HeroBillboard(sheet, scene);
    expect(hero.mat.transparent).toBe(true); // transparente Pass → sonst läge der additive Glow über der Silhouette
    expect(hero.mesh.renderOrder).toBe(HERO_RENDER_ORDER);
    expect(HERO_RENDER_ORDER).toBe(5);
    expect(rig.lanternGlow.renderOrder).toBe(3);
    expect(rig.lanternBody.renderOrder).toBe(4);
    expect(hero.mesh.renderOrder).toBeGreaterThan(rig.lanternBody.renderOrder);
    expect(hero.mesh.renderOrder).toBeGreaterThan(rig.lanternGlow.renderOrder);
    expect(hero.mat.depthWrite).toBe(true); // Weltverdeckung unangetastet
  });

  it("Laterne-Warm-Kern bleibt Palette (lantern) — kein Fullbright durch die Alpha-Deckelung", () => {
    const rig = new LightsRig(new THREE.Scene());
    expect(rig.lantern.color.getHex()).toBe(PAL[C.lantern]);
    expect(rig.lantern.intensity).toBeGreaterThan(0);
  });
});
