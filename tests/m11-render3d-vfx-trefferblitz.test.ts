/**
 * tests/m11-render3d-vfx-trefferblitz.test.ts — Lane
 * m11-render3d-vfx-trefferblitz-rest (K3).
 *
 * Vertrag des Hit-Blitz-Overlays (K2): der HIT-Einschlag (EIN gemeinsamer
 * Zweig fuer alle 6 Basiswaffen) bekommt in den ersten 3 RENDER-Frames einen
 * additiven Weiss-Ramp + 1-Texel-Kontur ueber das Instanz-Attribut `iFlash`.
 * Gepinnt wird:
 *  (a) Frame-Takt: Frame 0..2 an (fallende Rampe), ab Frame 3 exakt 0,
 *  (b) additiv: Level > 0, nie negativ, Farben aus der Palette (candleWhite/
 *      boneLight) — kein neuer Farbwert,
 *  (c) harter Rueckfall: ab Frame 3 sind ALLE Instanz-Arrays bitgleich zum
 *      Kontroll-Layer mit `hitFlashFrames: 0` (kein Restlicht, kein Flackern),
 *  (d) 6/6 Basiswaffen laufen durch denselben Zweig (kein weaponId-if),
 *  (e) Kapazitaet/Draw-Calls unveraendert (ein Attribut mehr, gleiche Gruppe),
 *  (f) Slot-Reuse traegt keinen Rest-Blitz.
 *
 * Kein Renderer/WebGL: FxLayer ist node-faehig (Atlas null → Masken-Fallback);
 * geprueft wird der Vertrag der Instanzdaten, die der Shader liest.
 */
import { describe, expect, it } from "vitest";
import * as THREE from "three";

import {
  FX_HIT_FLASH_CONTOUR,
  FX_HIT_FLASH_CORE_ALPHA,
  FX_HIT_FLASH_CORE_FULL_LEVEL,
  FX_HIT_FLASH_CORE_INK_MIX,
  FX_HIT_FLASH_FRAMES,
  FX_HIT_FLASH_RIM_ALPHA,
  FX_HIT_FLASH_RIM_EDGE_HI,
  FX_HIT_FLASH_RIM_EDGE_LO,
  FX_HIT_FLASH_LEVELS,
  FX_QUAD_CAPACITY,
  FxLayer,
  fxHitImpactTileForSimWeapon,
  hitFlashLevel,
} from "../src/render3d/fx";
import { SIM_EVENT, SIM_WEAPON_ID, SimEventRing } from "../src/sim/events";
import { PAL } from "../src/palette";
import { createSimBindSource } from "../src/render3d/simSource";
import { SimEventsBridge } from "../src/render3d/simEventsBridge";
import { setGameView } from "../src/config";

const BASE_WEAPONS = ["ember", "flail", "frost", "thorn", "storm", "lantern"] as const;

function makeLayer(options: { hitFlashFrames?: number } = {}) {
  const ring = new SimEventRing();
  const fx = new FxLayer(new THREE.Scene(), ring, options);
  return { fx, ring };
}

function activeHit(fx: FxLayer) {
  return fx.quads.find((s) => s.active && s.kind === SIM_EVENT.HIT);
}

/** Inhalt des gerenderten Teils eines Instanz-Arrays (nur gerenderte Slots). */
function rendered(arr: Float32Array, stride: number, count: number): number[] {
  return Array.from(arr.slice(0, Math.max(0, count) * stride));
}

describe("K2 (a) — Frame-Takt: 0..2 an, 3 aus", () => {
  it("frischer HIT blaetzt genau 3 Render-Frames, dann exakt 0", () => {
    const { fx, ring } = makeLayer();
    ring.pushHit(11, 3, 64, 96, 20, SIM_WEAPON_ID.ember);
    const levels: number[] = [];
    for (let frame = 0; frame <= 5; frame++) {
      fx.update(1 / 60);
      levels.push(fx.quadFlashArray[0]);
    }
    expect(levels.slice(0, 3)).toEqual(FX_HIT_FLASH_LEVELS.slice(0, 3).map((v) => Math.fround(v)));
    expect(levels[3]).toBe(0);
    expect(levels[4]).toBe(0);
    expect(levels[5]).toBe(0);
    expect(FX_HIT_FLASH_FRAMES).toBe(3);
  });

  it("Rampe faellt (Peak im ersten Frame) und ist nie negativ", () => {
    expect(FX_HIT_FLASH_LEVELS.length).toBe(FX_HIT_FLASH_FRAMES);
    for (let i = 0; i < FX_HIT_FLASH_LEVELS.length; i++) {
      expect(FX_HIT_FLASH_LEVELS[i]).toBeGreaterThan(0);
      if (i > 0) expect(FX_HIT_FLASH_LEVELS[i]).toBeLessThan(FX_HIT_FLASH_LEVELS[i - 1]);
    }
    expect(hitFlashLevel(0)).toBe(0);
    expect(hitFlashLevel(-1)).toBe(0);
    expect(hitFlashLevel(3)).toBe(FX_HIT_FLASH_LEVELS[0]);
    expect(hitFlashLevel(1)).toBe(FX_HIT_FLASH_LEVELS[2]);
    expect(hitFlashLevel(4)).toBe(FX_HIT_FLASH_LEVELS[0]); // mehr als voll -> Peak
    expect(hitFlashLevel(0)).toBe(0); // Fenster zu -> kein Restlicht
  });

  it("jeder Render-Frame mit Blitz verbraucht genau EINEN Blitz-Frame", () => {
    const { fx, ring } = makeLayer();
    ring.pushHit(11, 3, 64, 96, 20, SIM_WEAPON_ID.ember);
    fx.update(1 / 240);
    const slot = activeHit(fx)!;
    expect(slot.flashFrames).toBe(2); // Frame 0 geschrieben, ein Frame verbraucht
    fx.update(1 / 240);
    expect(slot.flashFrames).toBe(1);
    fx.update(1 / 240);
    expect(slot.flashFrames).toBe(0);
    // Der vierte Render-Frame schreibt den alten Wert (exakt 0) ins Array.
    fx.update(1 / 240);
    expect(Object.is(fx.quadFlashArray[0], 0)).toBe(true);
  });

  it("hitFlashFrames: 0 schaltet das Overlay ab (A/B-Hebel)", () => {
    const { fx, ring } = makeLayer({ hitFlashFrames: 0 });
    ring.pushHit(11, 3, 64, 96, 20, SIM_WEAPON_ID.ember);
    fx.update(1 / 60);
    expect(activeHit(fx)!.flashFrames).toBe(0);
    expect(fx.quadFlashArray[0]).toBe(0);
  });
});

describe("K2 (b) — Palette-SSOT: Kern mix(Tint, ink), Rand ink", () => {
  it("Kern = 45 % ink + Deckkraft 0,55, Randfarbe ink (AD-Muss dunkle Kontur)", () => {
    const norm = (hex: number) => [
      ((hex >> 16) & 0xff) / 255,
      ((hex >> 8) & 0xff) / 255,
      (hex & 0xff) / 255,
    ];
    // PAL ist das 32-Farben-Paletten-Array des Spiels (SSOT).
    // Vertragsaenderung Lane r7 K1 (begruendet im Commit): der Kern war bis R6
    // additiv candleWhite (PAL[12]) und auf 216,9-hellen Koerpern unsichtbar.
    // Neues Soll: premultiplied mix(Tint, ink, 0.45) mit a = 0,55.
    expect(FX_HIT_FLASH_CORE_INK_MIX).toBeCloseTo(0.45, 6);
    expect(FX_HIT_FLASH_CORE_ALPHA).toBeCloseTo(0.55, 6);
    expect(FX_HIT_FLASH_CORE_FULL_LEVEL).toBeCloseTo(0.75, 6);
    expect(FX_HIT_FLASH_CONTOUR).toEqual(norm(PAL[0])); // ink
    expect(FX_HIT_FLASH_RIM_ALPHA).toBeCloseTo(0.8, 6);
  });

  it("Kern dunkelt auf hellem Koerper ab (Premultiplied, kein Additiv-Wert)", () => {
    // Formel des Shaders: out = mix(Tint, ink, 0.45)·a + Ziel·(1-a), a = 0,55.
    const ink = 0x06 / 255;
    const out = (tintL: number, dst: number) => {
      const core = tintL * (1 - FX_HIT_FLASH_CORE_INK_MIX) + ink * FX_HIT_FLASH_CORE_INK_MIX;
      return core * FX_HIT_FLASH_CORE_ALPHA + dst * (1 - FX_HIT_FLASH_CORE_ALPHA);
    };
    const bone = 216.9 / 255; // gemessene Knochenwand (Bild-Deckel)
    expect((out(1, bone) - bone) * 255).toBeLessThanOrEqual(-40); // weissester Tint
    expect((out(148 / 255, bone) - bone) * 255).toBeLessThanOrEqual(-60);
    // Auf dunklem Grund wird DERSELBE Kern heller (Kontrast in beide Richtungen).
    expect(out(148 / 255, 40 / 255)).toBeGreaterThan(40 / 255);
    // ink: dunkelster Palettenton -> Luma < 0.1.
    const luma = (rgb: readonly number[]) => 0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2];
    expect(luma(FX_HIT_FLASH_CONTOUR)).toBeLessThan(0.1);
  });
});

/**
 * K1 (Lane m11-render3d-vfx-trefferblitz-r7): der Blitz-Rand ist eine
 * BILD-PIXEL-Kante (Derivativ der Alpha-Kante), kein 8-Nachbar-Sampling in
 * Texel-Schritten (das schwankte mit 0,43 Bild-px/Texel zwischen 1 und 3 px).
 * Gradient = max(|dFdx|,|dFdy|) (Chebyshev): `fwidth` (=|dx|+|dy|) halbierte
 * dpx auf Diagonalen, dort fiel der Rand komplett weg (belegt r7-kern).
 */
describe("K1 (r7) — Randbreite als Bild-px-Kante", () => {
  function frag(): string {
    const { fx } = makeLayer();
    return ((fx.group.children[0] as THREE.Mesh).material as THREE.ShaderMaterial).fragmentShader;
  }

  it("Rand nutzt den Bild-px-Gradienten der Alpha-Kante (0,4…1,3 px)", () => {
    const f = frag();
    // Chebyshev-Gradient statt fwidth: fwidth=|dx|+|dy| halbiert dpx auf
    // Diagonalen -> der Rand verschwand dort (Probe r7-kern, belegt).
    expect(f).toContain("max(abs(dFdx(tex.a)), abs(dFdy(tex.a)))");
    expect(f).toContain("(0.5 - tex.a) / aa");
    expect(FX_HIT_FLASH_RIM_EDGE_LO).toBeCloseTo(0.4, 6);
    expect(FX_HIT_FLASH_RIM_EDGE_HI).toBeCloseTo(1.3, 6);
    // Der Bild-px-Rand liegt AUSSERHALB der 0,5-Alpha-Kante.
    expect(FX_HIT_FLASH_RIM_EDGE_LO).toBeGreaterThan(0);
    expect(FX_HIT_FLASH_RIM_EDGE_HI).toBeLessThan(2);
  });

  it("kein 8-Nachbar-Sampling mehr im Blitz-Zweig", () => {
    const f = frag();
    const branch = f.slice(f.indexOf("if (vFlash > 0.0)"));
    expect(branch).not.toContain("vec2(tu, tv)");
    expect(branch).not.toContain("vec2(tu, -tv)");
  });
});

describe("K2 (c) — harter Rueckfall: Frame 3 bitgleich zum alten Stand", () => {
  it("nach dem Blitz sind Pos/Farbe/Meta/Sprite/Flash bitgleich zur Kontrolle ohne Overlay", () => {
    const a = makeLayer(); // Blitz an
    const b = makeLayer({ hitFlashFrames: 0 }); // Kontrolle = alter Stand
    for (const { ring } of [a, b]) {
      ring.pushHit(4242, 7, 64, 96, 20, SIM_WEAPON_ID.flail);
    }
    // 4 Frames: 0..2 Blitz, Frame 3 muss exakt der Kontrolle entsprechen.
    for (let i = 0; i < 4; i++) {
      a.fx.update(1 / 60);
      b.fx.update(1 / 60);
    }
    const count = a.fx.metrics.renderedQuads;
    expect(count).toBe(1);
    expect(b.fx.metrics.renderedQuads).toBe(1);
    for (const [arrA, arrB, stride] of [
      [a.fx.quadPosArray, b.fx.quadPosArray, 4],
      [a.fx.quadColArray, b.fx.quadColArray, 4],
      [a.fx.quadMetaArray, b.fx.quadMetaArray, 4],
      [a.fx.quadSpriteArray, b.fx.quadSpriteArray, 4],
      [a.fx.quadFlashArray, b.fx.quadFlashArray, 1],
    ] as const) {
      expect(rendered(arrA, stride, count)).toEqual(rendered(arrB, stride, count));
    }
    // Und der Flash-Anteil ist exakt 0 (nicht 1e-6).
    expect(Object.is(a.fx.quadFlashArray[0], 0)).toBe(true);
    expect(activeHit(a.fx)!.flashFrames).toBe(0);
  });

  it("kein Rest-Blitz, wenn ein Nicht-HIT-Ereignis einen Slot neu belegt", () => {
    const { fx, ring } = makeLayer();
    ring.pushHit(11, 3, 64, 96, 20, SIM_WEAPON_ID.ember);
    for (let i = 0; i < 5; i++) fx.update(1 / 60);
    const hit = activeHit(fx)!;
    expect(hit.flashFrames).toBe(0);
    // K411: DEATH belegt keinen Quad-Slot mehr -> CHEST als Nicht-HIT-Quad.
    ring.pushChest(12, 64, 96);
    fx.update(1 / 60);
    const chest = fx.quads.find((s) => s.active && s.kind === SIM_EVENT.CHEST)!;
    expect(chest).toBeTruthy();
    expect(chest.flashFrames).toBe(0);
    // Der CHEST-Slot ist der zweite gerenderte -> Flash-Eintrag exakt 0.
    expect(Object.is(fx.quadFlashArray[1], 0)).toBe(true);
  });
});

describe("K2 (d) — 6/6 Basiswaffen ueber EINEN gemeinsamen Zweig", () => {
  for (const id of BASE_WEAPONS) {
    it(`${id}: HIT-Slot traegt Blitz + eigenes Einschlag-Tile`, () => {
      const { fx, ring } = makeLayer();
      ring.pushHit(99, 5, 48, 80, 20, SIM_WEAPON_ID[id]);
      fx.update(1 / 60);
      const slot = activeHit(fx)!;
      expect(slot).toBeTruthy();
      expect(slot.flashFrames).toBe(FX_HIT_FLASH_FRAMES - 1);
      expect(fx.quadFlashArray[0]).toBe(Math.fround(FX_HIT_FLASH_LEVELS[0]));
      expect(slot.spriteTile).toBe(fxHitImpactTileForSimWeapon(SIM_WEAPON_ID[id]));
      expect(slot.spriteTile).toBeGreaterThanOrEqual(0);
    });
  }

  it("unbekannte Waffe bekommt denselben Blitz (kein weaponId-if)", () => {
    const { fx, ring } = makeLayer();
    ring.pushHit(99, 5, 48, 80, 20, SIM_WEAPON_ID.NONE);
    fx.update(1 / 60);
    expect(activeHit(fx)!.flashFrames).toBe(FX_HIT_FLASH_FRAMES - 1);
    expect(fx.quadFlashArray[0]).toBe(Math.fround(FX_HIT_FLASH_LEVELS[0]));
  });
});

describe("K2 (e) — Budget: Kapazitaet + Draw-Calls unveraendert", () => {
  it("Pool-Kapazitaet, Gruppe und Mesh-Anzahl bleiben gleich", () => {
    const { fx } = makeLayer();
    expect(FX_QUAD_CAPACITY).toBe(128);
    expect(fx.quads.length).toBe(FX_QUAD_CAPACITY);
    // Gruppe: Quad + Ring + Todes-Funken (K411) + Boden-Decal + Boden-Licht = 5.
    expect(fx.group.children.length).toBe(5);
    // Der Blitz ist ein Instanz-Attribut am BESTEHENDEN Quad-Mesh.
    const geo = (fx.group.children[0] as THREE.Mesh).geometry as THREE.InstancedBufferGeometry;
    expect(geo.getAttribute("iFlash").itemSize).toBe(1);
    expect((geo.getAttribute("iFlash").array as Float32Array).length).toBe(FX_QUAD_CAPACITY);
  });

  it("kein Blitz ohne Sprite-Atlas: Instanzdaten bleiben schreibbar (Node-Fallback)", () => {
    const { fx, ring } = makeLayer();
    ring.pushHit(99, 5, 48, 80, 20, SIM_WEAPON_ID.thorn);
    fx.update(1 / 60);
    // Atlas ist in node null -> spriteFlag 0, der Blitz steht trotzdem im
    // Instanz-Array (Shader betritt den Sprite-Zweig nicht).
    expect(fx.quadSpriteArray[3]).toBe(0);
    expect(fx.quadFlashArray[0]).toBe(Math.fround(FX_HIT_FLASH_LEVELS[0]));
  });
});

describe("K3 — Sim-Paritaet: das Overlay beruehrt die Sim nicht", () => {
  /** 600 feste Sim-Ticks, HIT-Ticks gesammelt; optional mit FxLayer am Ring. */
  function run(withFx: boolean) {
    setGameView(640, 360, 1);
    const src = createSimBindSource(90210, { combat: "player" });
    const probe = src as unknown as {
      chestRewardTarget: unknown;
      entities: { alive: boolean; hp: number }[];
      px: number;
      py: number;
    };
    let build = { weapons: [{ id: "ember", level: 8, timer: 0 }], passives: [] };
    probe.chestRewardTarget = { getBuild: () => build, setBuild: (b: typeof build) => { build = b; } };
    src.stepTick(); // Build uebernehmen
    src.debugSpawnEnemyNearPlayer("skeleton", 40, 1337);
    for (const e of probe.entities) if (e.alive) e.hp = 1e9; // god mode: keine Tode
    const ring = new SimEventRing();
    new SimEventsBridge(src.simView.enemies, ring);
    const fx = withFx ? new FxLayer(new THREE.Scene(), ring) : null;
    const ticks: number[] = [];
    const forward = {
      onSimEvent(e: { kind: number; tick: number }) {
        if (e.kind === SIM_EVENT.HIT) ticks.push(e.tick);
        if (fx) fx.onSimEvent(e as never);
      },
    };
    for (let chunk = 0; chunk < 30; chunk++) {
      for (let t = 0; t < 20; t++) src.stepTick();
      ring.drain(forward);
    }
    return { ticks, enemies: src.enemyCount(), px: probe.px, py: probe.py };
  }

  it("gleicher Seed + gleiche Ticks -> identische HIT-Ticks und Sim-Endstand", () => {
    const ohne = run(false);
    const mit = run(true);
    expect(mit.ticks).toEqual(ohne.ticks);
    expect(mit.ticks.length).toBeGreaterThan(100); // Waffe trifft wirklich
    expect(mit.enemies).toBe(ohne.enemies);
    expect(mit.px).toBe(ohne.px);
    expect(mit.py).toBe(ohne.py);
  });
});

/**
 * K1 (Lane m11-render3d-vfx-trefferblitz-premult): Blend-State des
 * FX-Quad-Materials ist PREMULTIPLIED statt additiv. Vertrag:
 *  (a) src=ONE, dst=ONE_MINUS_SRC_ALPHA (genau die Faktoren, mit denen
 *      alpha=0 zum alten additiven Ergebnis wird),
 *  (b) alle bisherigen Pfade geben alpha = 0 aus -> Beitrag = c·1 + Ziel·1,
 *      bitgleich zum alten AdditiveBlending,
 *  (c) die Blend-Gleichung macht damit BEIDE Richtungen moeglich: a=0 heller,
 *      a>0 dunkler (Ink-Rand, K2) — ohne zweiten Pass und ohne Draw-Call.
 */
describe("K1 (premult) — Blend-State des Quad-Materials", () => {
  function quadMaterial(fx: FxLayer): THREE.ShaderMaterial {
    // Gruppe = Quad-Mesh, Ring-Mesh, Boden, Licht (Reihenfolge aus dem Konstruktor)
    return (fx.group.children[0] as THREE.Mesh).material as THREE.ShaderMaterial;
  }

  it("Premultiplied-Faktoren statt AdditiveBlending", () => {
    const { fx } = makeLayer();
    const mat = quadMaterial(fx);
    expect(mat.blending).toBe(THREE.CustomBlending);
    expect(mat.blendEquation).toBe(THREE.AddEquation);
    expect(mat.blendSrc).toBe(THREE.OneFactor);
    expect(mat.blendDst).toBe(THREE.OneMinusSrcAlphaFactor);
    expect(mat.blending).not.toBe(THREE.AdditiveBlending);
  });

  it("normaler Pfad gibt alpha = 0 aus (bitgleich additiv)", () => {
    const { fx } = makeLayer();
    const frag = quadMaterial(fx).fragmentShader;
    expect(frag).toContain("float aPremul = 0.0;");
    expect(frag).toContain("gl_FragColor = vec4(c, aPremul)");
    // a wird NUR im Blitz-Branch (vFlash > 0) gesetzt (Deklaration bleibt 0).
    const beforeFlash = frag.slice(0, frag.indexOf("if (vFlash > 0.0)"));
    expect(beforeFlash).toContain("float aPremul = 0.0;");
    expect(beforeFlash).not.toContain("aPremul = edge");
  });

  it("Blend-Gleichung: a=0 ist exakt additiv, a>0 dunkelt ab", () => {
    // Ausgabe = src·1 + Ziel·(1-a)  (blendSrc=ONE, blendDst=ONE_MINUS_SRC_ALPHA)
    const out = (src: number, a: number, dst: number) => src + dst * (1 - a);
    const c = 0.42;
    const dst = 0.85;
    expect(out(c, 0, dst)).toBeCloseTo(c + dst, 12); // additiv, bitgleich
    // Ink-Rand (a=0.8) auf hellem Koerper: Ergebnis ist DUNKLER als das Ziel.
    const ink = 0x06 / 255; // PAL[0] ink, R-Kanal (dunkelster Ton)
    expect(out(ink * 0.8, 0.8, dst)).toBeLessThan(dst - 0.3);
  });
});
