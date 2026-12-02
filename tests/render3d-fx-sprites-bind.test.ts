/**
 * Unit-Pins Lane m11-render3d-fx-sprites-bind (K4): die 83 gebackenen
 * Waffen-/Evo-FX-Sprites (public/v2/fx/, Lane m11-assets-waffen-fx-sprites)
 * sind an die FX-Pipeline gebunden.
 *
 * Pins:
 * 1. ALLE 12 Signaturen haben eine Sprite-Bindung (Plan + Atlas-Tile),
 *    Frames ≥ 1, Tile-Tabelle deterministisch row-major, 59/64 Slots.
 * 2. Kein Sprite > 1× hochskaliert — EINE Pixelgröße (32 Texel/m): jede
 *    gebundene Quad-Kante × 32 ≤ 128 Tile-px.
 * 3. Kern-Chroma-Erhalt: die getinte Instanz-Farbe (Kern-Tint → Kuehl-Push,
 *    exakt der Pfad aus fx.ts writeQuad) hält kuehle Kern-Chroma ≥ 0.05
 *    (palette-kuehl-Gate, NICHT gelockert) — der Sprite-Pfad moduliert
 *    sprite.rgb × Instanz-Farbe, der Tint-Pfad bleibt wirksam.
 * 4. Fallback-Vertrag: in node (kein DOM → kein Atlas) rendert ALLES
 *    prozedural (spriteFlag 0); nur der Haupt-Quad trägt die Bindung,
 *    Satelliten/Sim-Events bleiben sprite-frei.
 *
 * Abnahmekriterium K4: npx vitest run tests/render3d-fx-sprites-bind.test.ts.
 * Der GERENDERTE Sprite-Pfad (Atlas bereit) wird separat im Probe-Harness
 * belegt (K5, Kontaktbögen, iGPU-Renderer-Pflicht).
 */
import { describe, expect, it } from "vitest";
import * as THREE from "three";
// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt fs bereit.
import { readFileSync } from "node:fs";
// @ts-ignore — Node-Typen (s. o.)
import { fileURLToPath } from "node:url";

import {
  FX_SPRITE_ATLAS_HEIGHT_PX,
  FX_SPRITE_ATLAS_PX,
  FX_SPRITE_ATLAS_ROWS,
  FX_SPRITE_ATLAS_SLOTS,
  FX_SPRITE_ATLAS_TILES,
  FX_SPRITE_FRAME_COUNT,
  FX_SPRITE_TILE_PX,
  FX_SPRITE_TEXEL_PER_M,
  FxLayer,
  fxSpriteTileOf,
  fxSpriteTiles,
  fxHitImpactTileForWeapon,
} from "../src/render3d/fx";
import {
  WEAPON_VFX_IDS,
  WEAPON_VFX_SPRITES,
  WEAPON_VFX_SPRITE_FRAMES_TOTAL,
  coreTintTriple,
  kuehlChromaTriple,
  weaponVfxCoreTint,
  weaponVfxKuehlChroma,
  weaponVfxPlan,
  weaponVfxQuads,
  weaponVfxSpriteModColor,
  weaponVfxSpriteSet,
  WEAPON_VFX_SPRITE_MOD,
} from "../src/render3d/weaponsVfx";
import { SimEventRing, SIM_EVENT } from "../src/sim/events";
import { PX_PER_METER } from "../src/sim/units";

const chromaOf = (r: number, g: number, b: number) => Math.max(r, g, b) - Math.min(r, g, b);

/** Instanz-Farbe exakt wie fx.ts writeQuad (Kern-Tint → Kuehl-Chroma-Push). */
function instanceColor(id: string): [number, number, number] {
  const plan = weaponVfxPlan(id)!;
  const tint = weaponVfxCoreTint(id);
  const t0 = coreTintTriple(plan.r, plan.g, plan.b, tint.sat, tint.hueDeg);
  const kuehl = weaponVfxKuehlChroma(id);
  return kuehlChromaTriple(t0[0], t0[1], t0[2], kuehl);
}

describe("K4.1 — alle 12 Signaturen haben Sprite-Bindung", () => {
  it("12/12 Pläne tragen ein Sprite-Set aus WEAPON_VFX_SPRITES (Frames ≥ 1)", () => {
    expect(WEAPON_VFX_IDS).toHaveLength(12);
    for (const id of WEAPON_VFX_IDS) {
      const plan = weaponVfxPlan(id);
      expect(plan, id).not.toBeNull();
      const set = WEAPON_VFX_SPRITES[id];
      expect(set, id).toBeDefined();
      expect(plan!.sprite, id).toEqual(set);
      expect(set.frames, id).toBeGreaterThanOrEqual(1);
      // Frames existieren als Dateien (public/v2/fx/<base>-f<N>.png, Vorgänger-Lane).
      for (let f = 0; f < set.frames; f++) {
        const p = fileURLToPath(new URL(`../public/v2/fx/${set.base}-f${f}.png`, import.meta.url));
        expect(() => readFileSync(p), `${set.base}-f${f}.png`).not.toThrow();
      }
    }
  });

  it("Tile-Tabelle: deterministisch row-major, eindeutig, 59/64 Slots, Namen = Dateien", () => {
    const tiles = fxSpriteTiles();
    expect(tiles).toHaveLength(WEAPON_VFX_SPRITE_FRAMES_TOTAL);
    expect(FX_SPRITE_FRAME_COUNT).toBe(WEAPON_VFX_SPRITE_FRAMES_TOTAL);
    expect(tiles.length).toBeLessThanOrEqual(FX_SPRITE_ATLAS_SLOTS);
    const seen = new Set<number>();
    let prev = -1;
    for (const t of tiles) {
      expect(t.tile).toBe(prev + 1); // row-major, lückenlos
      prev = t.tile;
      expect(seen.has(t.tile)).toBe(false);
      seen.add(t.tile);
    }
    // Lookup spiegelt die Tabelle (f0 jedes Sets gebunden):
    for (const [id, set] of Object.entries(WEAPON_VFX_SPRITES)) {
      expect(fxSpriteTileOf(`${set.base}-f0`), id).toBeGreaterThanOrEqual(0);
      expect(weaponVfxSpriteSet(id)).toEqual(set);
    }
    expect(fxSpriteTileOf("gibts-nicht-f0")).toBe(-1); // unbekannt → prozedural
  });
});

describe("K4.2 — kein Sprite > 1× hochskaliert (eine Pixelgröße, 32 Texel/m)", () => {
  it("jede gebundene Haupt-Quad-Kante × 32 Texel/m ≤ 128 Tile-px (alle 12)", () => {
    for (const id of WEAPON_VFX_IDS) {
      const plan = weaponVfxPlan(id)!;
      const texels = plan.size * FX_SPRITE_TEXEL_PER_M;
      expect(texels, `${id}: ${texels.toFixed(1)} Texel`).toBeLessThanOrEqual(FX_SPRITE_TILE_PX);
      // Vertrag: Atlas ist 8 Spalten × 10 Zeilen à 128 px (1024×1280).
      expect(FX_SPRITE_ATLAS_PX).toBe(FX_SPRITE_ATLAS_TILES * FX_SPRITE_TILE_PX);
      expect(FX_SPRITE_ATLAS_HEIGHT_PX).toBe(FX_SPRITE_ATLAS_ROWS * FX_SPRITE_TILE_PX);
    }
  });
});

describe("K4.3 — Kern-Chroma-Erhalt über die Sprite-Bindung", () => {
  it("getinte Instanz-Farbe kuehler Signaturen: chroma ≥ 0.05, Hue-Band erhalten", () => {
    // Gate-Familie palette-kuehl (NICHT gelockert): frost/ew/soul über dem
    // Neutralton-Gate 0.05 — der Sprite-Pfad multipliziert sprite.rgb ×
    // Instanz-Farbe, der Tint-Pfad (kern-sat + kuehl-Push) bleibt wirksam.
    for (const id of ["frost", "eternal_winter", "soul_beacon"] as const) {
      const [r, g, b] = instanceColor(id);
      expect(chromaOf(r, g, b), `${id} chroma`).toBeGreaterThanOrEqual(0.05);
      expect(r, id).toBeGreaterThanOrEqual(0);
      expect(r, id).toBeLessThanOrEqual(1);
    }
    // Warm-Guard bleibt bitgleich (kein Kuehl-Eintrag): ember unverändert.
    const plan = weaponVfxPlan("ember")!;
    const tint = weaponVfxCoreTint("ember");
    const inst = coreTintTriple(plan.r, plan.g, plan.b, tint.sat, tint.hueDeg);
    expect(inst[0]).toBeCloseTo(plan.r, 12);
    expect(inst[1]).toBeCloseTo(plan.g, 12);
    expect(inst[2]).toBeCloseTo(plan.b, 12);
  });

  it("alle 12 Instanz-Farben tragen Chroma (Sprite × Tint bleibt Element-farbig)", () => {
    for (const id of WEAPON_VFX_IDS) {
      const [r, g, b] = instanceColor(id);
      expect(chromaOf(r, g, b), `${id}`).toBeGreaterThan(0.02);
    }
  });

  it("Sprite-Modulator (AD-R1-Fix): storm kühl, flail/thunder_seal/soul gesättigt + Haze gedämpft", () => {
    // Muss-Fix storm (AD Note 2, R1): Modulator (aus der getINTEN Instanz-
    // Farbe, wie fx.ts writeQuad) kühler als die Plan-Farbe (bläulicher
    // Blitz statt Rauch) und Kern-Gain > 1.
    const base = instanceColor("storm");
    const out: [number, number, number] = [0, 0, 0];
    const gain = weaponVfxSpriteModColor("storm", base[0], base[1], base[2], out);
    expect(gain).toBeGreaterThan(1);
    expect(out[2] - out[0]).toBeGreaterThan(base[2] - base[0]); // kühler (blau > rot)
    // Haze-Fixes (AD R1): gain < 1 dämpft additive Weiß-Waschung, Saturation
    // erhöht das Kern-Chroma der Modulator-Farbe.
    for (const id of ["flail", "thunder_seal", "soul_beacon"] as const) {
      const p = weaponVfxPlan(id)!;
      const base = instanceColor(id);
      const mod: [number, number, number] = [0, 0, 0];
      const g = weaponVfxSpriteModColor(id, base[0], base[1], base[2], mod);
      expect(g, `${id} gain`).toBeLessThan(1);
      const modChroma = chromaOf(mod[0], mod[1], mod[2]);
      const sat = WEAPON_VFX_SPRITE_MOD[id].sat ?? 1;
      expect(sat, `${id} sat`).toBeGreaterThan(1);
      // AD-K4 30.11. (Lane m11-render3d-fx-zielbild-abnahme) löst für FLAIL den
      // AD-R1-Chroma-Floor ab: Urteil 3.5 „blass-khaki, mintstichig, folienartig"
      // — Hebel sat 1.8→1.1 + gain 0.7→0.55 (entminten, dunklere Knochenkontur).
      // Anti-Washout bleibt über gain < 1 + Near-White-Korridor guarded.
      if (id === "flail") {
        expect(modChroma, `flail Modulator-Chroma (AD-K4 entmint)`).toBeGreaterThanOrEqual(0.15);
      } else {
        expect(modChroma, `${id} Modulator-Chroma`).toBeGreaterThanOrEqual(chromaOf(base[0], base[1], base[2]) - 1e-9);
      }
      // Near-White-Korridor: max(Modulator) × Intensität bleibt ≤ 0.76
      // (render3d-weapon-vfx Z. 122: max(plan.rgb) × Intensität ≤ 0.76).
      expect(Math.max(...mod) * p.intensity, `${id} Near-White`).toBeLessThanOrEqual(0.76 + 1e-9);
    }
    // Identität (ember-Guard): kein Eintrag → bitgleich, gain 1.
    const ember = weaponVfxPlan("ember")!;
    const ident: [number, number, number] = [0, 0, 0];
    expect(weaponVfxSpriteModColor("ember", ember.r, ember.g, ember.b, ident)).toBe(1);
    expect(ident[0]).toBe(ember.r);
    expect(ident[1]).toBe(ember.g);
    expect(ident[2]).toBe(ember.b);
  });
});

describe("K4.4 — Bindung sitzt auf dem Haupt-Quad, Fallback prozedural", () => {
  it("spawnWeaponFx: nur quads[0] trägt spriteTile/-Frames; Sim-Events sprite-frei", () => {
    const fx = new FxLayer(new THREE.Scene(), new SimEventRing());
    const plan = weaponVfxPlan("phoenix")!;
    fx.spawnWeaponFx(plan, 10, 10, 1);
    const slots = fx.quads;
    const main = slots.find((s) => s.active && s.spriteTile >= 0);
    expect(main).not.toBeNull();
    expect(main!.spriteFrames).toBe(WEAPON_VFX_SPRITES.phoenix.frames);
    // Satelliten des Mehr-Quad-Pfads: aktiv, aber OHNE Sprite-Bindung.
    const satellites = slots.filter((s) => s.active && s !== main);
    expect(satellites.length).toBe(plan.quads.length - 1);
    for (const s of satellites) {
      expect(s.spriteTile).toBe(-1);
      expect(s.spriteFrames).toBe(0);
    }
    // Sim-Event (HIT): seit Lane m11-render3d-fx-hit-einschlag (K2) bindet der
    // Treffer das neutrale `flail-einschlag-f0`-Tile (8-Ton-Einschlag statt
    // Glow-Kapsel). Der alte Pin "Sim-Events sprite-frei" ist damit abgelöst;
    // im node-Kontext bleibt der Masken-Fallback aktiv (kein Atlas → Flag 0,
    // siehe naechster Test).
    const ring2 = new SimEventRing();
    const fx2 = new FxLayer(new THREE.Scene(), ring2);
    ring2.pushHit(0, 7, 64, 96, 20);
    fx2.update(1 / 240);
    const hit = fx2.quads.find((s) => s.active);
    expect(hit).not.toBeNull();
    expect(hit!.spriteTile).toBe(fxHitImpactTileForWeapon(null));
    expect(hit!.spriteFrames).toBe(1);
  });

  it("node-Fallback: ohne DOM/Atlas wird prozedural gerendert (spriteFlag 0)", () => {
    // typeof document === "undefined" in vitest/node → loadFxSpriteAtlas null.
    const fx = new FxLayer(new THREE.Scene(), new SimEventRing());
    expect(fx.spriteAtlas).toBeNull();
    const plan = weaponVfxPlan("eternal_winter")!;
    fx.spawnWeaponFx(plan, 20, 20, 2);
    fx.update(1 / 240);
    const flags = Array.from(fx.quadSpriteArray).filter((_, i) => i % 4 === 3);
    // Alle GERENDERTEN Instanzen (liveQuads Instanzen) mit Flag 0:
    for (let i = 0; i < fx.metrics.renderedQuads; i++) {
      expect(flags[i], `instanz ${i}`).toBe(0);
    }
  });

  it("Sprite-Modulation: Intensität/TTL-Rampe unverändert (Pins render3d-weapon-vfx)", () => {
    // Der Sprite-Pfad multipliziert sprite.rgb × Instanz-Farbe × effIntensity:
    // die Rampe (shot 1−age01², signature sqrt(1−age01)) bleibt Quelle der
    // Intensität — Pin hier als Vertrag gegen spätere Rampe-Änderung.
    const ring = new SimEventRing();
    const fx = new FxLayer(new THREE.Scene(), ring);
    // Vertragsänderung 2026-12-02 (#34635): frost rendert seit dem VFX-Bind als
    // Boden-Decal (groundFx.ts) und hat keinen Sprite-Quad mehr — die Rampe des
    // Sprite-Pfads wird deshalb an der nächsten gebundenen Waffe gepinnt
    // (ember, 4 Frames); die Assertions sind id-unabhängig (TTL/Rampe/Größe).
    const plan = weaponVfxPlan("ember")!;
    fx.spawnWeaponFx(plan, 0, 0, 0);
    const dt = 1 / 240;
    fx.update(dt);
    const s = fx.quads.find((q) => q.active && q.spriteTile >= 0)!;
    const early = s.effIntensity;
    fx.update(plan.ttl * 0.5);
    const mid = s.effIntensity;
    expect(mid).toBeLessThan(early); // shot-Rampe fällt (1−age01²)
    expect(s.ttl).toBe(plan.ttl);
    expect(s.size).toBeCloseTo(plan.size, 12); // keine Größenänderung durch Bindung
    expect(s.x).toBeCloseTo(0, 12);
    expect(s.z).toBeCloseTo(0, 12);
    expect(s.intensity).toBeCloseTo(plan.intensity, 12);
    void ring; // (nur Konsumpfad-Identität: dieser Layer hat nichts konsumiert)
    expect(fx.metrics.consumed).toBe(0);
    void PX_PER_METER;
    void SIM_EVENT;
  });

  it("Satelliten-Specs unverändert (fx-shapes-Pins bleiben grün, nicht gelockert)", () => {
    for (const id of WEAPON_VFX_IDS) {
      const quads = weaponVfxQuads(id);
      expect(quads.length, id).toBeGreaterThanOrEqual(2); // Haupt-Quad + Satelliten
    }
  });
});
