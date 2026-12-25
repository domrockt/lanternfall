/**
 * tests/render3d-fx-hit-einschlag.test.ts — Lane m11-render3d-fx-hit-einschlag (K3).
 *
 * Vertrag des Treffer-Einschlags (K2): `SIM_EVENT.HIT` bindet das gebackene
 * 8-Ton-Einschlag-Tile (`*-einschlag-f0`, 128 px, harte Alpha) statt der
 * prozeduralen Glow-Kapsel. Gepinnt wird:
 *
 *  (a) der HIT-Zweig zeigt auf einen ECHTEN Atlas-Tile-Eintrag (kein
 *      `null`-Frame): Tile-Index >= 0, Name → Index-Map, PNG existiert,
 *  (b) unbekannte/fehlende Waffe → deterministischer Fallback auf das
 *      neutrale Default-Tile, kein Crash; ohne Atlas (node) rendert der
 *      bestehende Masken-Fallback (spriteFlag 0),
 *  (c) Determinismus: gleicher Seed/gleiches Event → gleiche Tile-Wahl,
 *  (d) Treffer-Geometrie UNVERAENDERT: ttl/size/height bitgleich zu den
 *      heutigen Konstanten (nur das Aussehen aendert sich).
 *
 * Kein Renderer/WebGL: FxLayer ist node-faehig (Atlas bleibt null → Maske).
 */
import { describe, expect, it } from "vitest";
import * as THREE from "three";
// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt fs bereit.
import { existsSync } from "node:fs";
// @ts-ignore — Node-Typen (s. o.)
import { fileURLToPath } from "node:url";

import {
  FX_HEIGHT,
  FX_HIT_IMPACT_BASES,
  FX_HIT_SPRITE_GAIN,
  FX_HIT_IMPACT_BY_WEAPON,
  FX_HIT_IMPACT_DEFAULT_BASE,
  FX_HIT_IMPACT_TILE_DEFAULT,
  FX_SIZE,
  FX_SPRITE_ATLAS_SLOTS,
  FX_SPRITE_ATLAS_TILES,
  FX_SPRITE_FRAME_COUNT,
  FX_TTL,
  FxLayer,
  fxHitImpactTileForWeapon,
  fxHitImpactTileForSimWeapon,
  fxHitImpactTiles,
  fxHitTintForSimWeapon,
  fxHitTintForWeapon,
  fxSpriteTileOf,
  fxSpriteTiles,
} from "../src/render3d/fx";
import { SIM_EVENT, SIM_WEAPON_ID, SIM_WEAPON_ID_BY_ID, SimEventRing } from "../src/sim/events";
import { weaponVfxPlan } from "../src/render3d/weaponsVfx";

const FX_DIR = fileURLToPath(new URL("../public/v2/fx", import.meta.url));

/** HIT-Quad einer frischen Ebene (node: kein DOM → Atlas null → Maske). */
function hitSlot(seedTick = 0, damage = 20) {
  const ring = new SimEventRing();
  const fx = new FxLayer(new THREE.Scene(), ring);
  ring.pushHit(seedTick, 7, 64, 96, damage);
  fx.update(1 / 240);
  return { fx, slot: fx.quads.find((s) => s.active) };
}

describe("K3 (a) — HIT-Zweig zeigt auf einen echten Atlas-Tile-Eintrag", () => {
  it("Default-Einschlag-Tile ist gebunden (Index >= 0, Name-Map, PNG existiert)", () => {
    expect(FX_HIT_IMPACT_TILE_DEFAULT).toBeGreaterThanOrEqual(0);
    expect(fxSpriteTileOf(`${FX_HIT_IMPACT_DEFAULT_BASE}-f0`)).toBe(FX_HIT_IMPACT_TILE_DEFAULT);
    expect(existsSync(`${FX_DIR}/${FX_HIT_IMPACT_DEFAULT_BASE}-f0.png`)).toBe(true);
  });

  it("alle 5 Basis-Einschlag-Tiles: eindeutige, lueckenlose Tiles ab 59, Dateien vorhanden", () => {
    const tiles = fxHitImpactTiles();
    expect(tiles).toHaveLength(FX_HIT_IMPACT_BASES.length);
    expect(tiles).toHaveLength(5);
    tiles.forEach((t, i) => {
      expect(t.name).toBe(`${FX_HIT_IMPACT_BASES[i]}-f0`);
      // Direkt hinter den 59 Waffen-/Evo-Frames, row-major, lueckenlos.
      expect(t.tile).toBe(FX_SPRITE_FRAME_COUNT + i);
      expect(fxSpriteTileOf(t.name)).toBe(t.tile);
      expect(existsSync(`${FX_DIR}/${t.name}.png`), t.name).toBe(true);
    });
    // Kein Ueberlauf: die Basis-Einschlaege passen in die Atlas-Kapazitaet
    // (seit m11-render3d-hit-evo-atlas 8x10 = 80 Slots; die Evo-Tiles 64-68
    // kommen additiv dazu, s. tests/render3d-hit-evo-atlas.test.ts).
    expect(fxSpriteTiles().length + tiles.length).toBeLessThanOrEqual(FX_SPRITE_ATLAS_SLOTS);
  });

  it("HIT-Slot traegt genau dieses Tile (kein null-Frame) und 1 Frame", () => {
    const { slot } = hitSlot();
    expect(slot).not.toBeUndefined();
    expect(slot!.kind).toBe(SIM_EVENT.HIT);
    expect(slot!.spriteTile).toBe(FX_HIT_IMPACT_TILE_DEFAULT);
    expect(slot!.spriteFrames).toBe(1);
  });
});

describe("K3 (b) — unbekannte Waffe → Fallback ohne Crash", () => {
  it("Waffe->Tile-Tabelle deckt alle Basiswaffen ab; Unbekanntes faellt auf das Default", () => {
    for (const set of FX_HIT_IMPACT_BASES) {
      const id = Object.keys(FX_HIT_IMPACT_BY_WEAPON).find((k) => FX_HIT_IMPACT_BY_WEAPON[k] === set)!;
      expect(id, set).toBeTruthy();
      expect(fxHitImpactTileForWeapon(id)).toBe(fxSpriteTileOf(`${set}-f0`));
    }
    // lantern hat seit m11-render3d-hit-evo-atlas ein eigenes Einschlag-Tile.
    expect(fxHitImpactTileForWeapon("lantern")).toBe(fxSpriteTileOf("lantern-einschlag-f0"));
    expect(fxHitImpactTileForWeapon("lantern")).not.toBe(FX_HIT_IMPACT_TILE_DEFAULT);
    expect(fxHitImpactTileForWeapon("gibts-nicht")).toBe(FX_HIT_IMPACT_TILE_DEFAULT);
    expect(fxHitImpactTileForWeapon("")).toBe(FX_HIT_IMPACT_TILE_DEFAULT);
    expect(fxHitImpactTileForWeapon(null)).toBe(FX_HIT_IMPACT_TILE_DEFAULT);
    expect(fxHitImpactTileForWeapon(undefined)).toBe(FX_HIT_IMPACT_TILE_DEFAULT);
  });

  it("ohne Atlas (node) rendert der bestehende Masken-Fallback (spriteFlag 0)", () => {
    const { fx, slot } = hitSlot();
    expect(slot).not.toBeUndefined();
    // Tile ist gebunden, aber der Atlas ist ohne DOM nicht bereit →
    // update() schreibt Flag 0 (Glow-Maske), kein Crash.
    const spriteArr = fx.quadSpriteArray;
    const flag = Array.from(spriteArr).filter((_, i) => i % 4 === 3);
    expect(flag.every((v) => v === 0)).toBe(true);
    expect(fx.metrics.renderedQuads).toBe(1);
  });

  it("unbekannte Waffe in der Tabelle liefert das Default-Tile (kein undefined)", () => {
    const tile = fxHitImpactTileForWeapon("hexenwerk");
    expect(Number.isInteger(tile)).toBe(true);
    expect(tile).toBe(FX_HIT_IMPACT_TILE_DEFAULT);
  });
});

describe("K3 (c) — Determinismus: gleicher Seed → gleiche Tile-Wahl", () => {
  it("wiederholte HIT-Events waehlen dasselbe Tile", () => {
    const a = hitSlot(11, 30).slot!;
    const b = hitSlot(11, 30).slot!;
    expect(a.spriteTile).toBe(b.spriteTile);
    expect(a.spriteFrames).toBe(b.spriteFrames);
    expect(a.spriteTile).toBe(FX_HIT_IMPACT_TILE_DEFAULT);
  });

  it("Tile-Tabelle ist stabil (zwei Aufrufe bitgleich, keine Map-Mutation)", () => {
    expect(fxHitImpactTiles()).toEqual(fxHitImpactTiles());
    expect(FX_HIT_IMPACT_BASES.length).toBe(5);
  });
});

describe("K3 (e) — R2: Sprite-Gain + Waffen-Tint (AD-Muss 1/4)", () => {
  it("HIT-Slot traegt den Dämpfungs-Gain, Waffen-/Evo-Quads nicht", () => {
    const { slot } = hitSlot();
    expect(slot!.spriteGain).toBe(FX_HIT_SPRITE_GAIN);
    expect(FX_HIT_SPRITE_GAIN).toBeGreaterThan(0);
    expect(FX_HIT_SPRITE_GAIN).toBeLessThan(1);
    const fx = new FxLayer(new THREE.Scene(), new SimEventRing());
    fx.spawnWeaponFx(weaponVfxPlan("ember")!, 10, 10, 1);
    expect(fx.quads.find((s) => s.active)!.spriteGain).toBe(1);
  });

  it("Tint ohne Waffen-ID ist bitgleich zum bisherigen Treffer-Ton (Erhalt-Pin)", () => {
    const t = fxHitTintForWeapon(null);
    expect(t).toEqual(fxHitTintForWeapon(undefined));
    expect(t).toEqual(fxHitTintForWeapon("gibts-nicht"));
    // Der Default entspricht Palette 19 flameBright (warm-weiß, wie bisher).
    expect(t[0]).toBeGreaterThan(t[1]);
    expect(t[1]).toBeGreaterThan(t[2]);
    // Tabelle deckt die 5 Einschlag-Waffen + lantern ab, jede ein gültiges Triple.
    for (const id of ["flail", "lantern", "ember", "frost", "thorn", "storm"]) {
      const c = fxHitTintForWeapon(id);
      expect(c).toHaveLength(3);
      for (const v of c) {
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThanOrEqual(1);
      }
    }
    // Familien sind unterscheidbar (AD-Kriterium C: mind. 3 Varianten).
    const families = new Set(
      ["flail", "ember", "frost", "thorn"].map((id) => fxHitTintForWeapon(id).join(",")),
    );
    expect(families.size).toBe(4);
  });
});

describe("K3 (d) — Treffer-Geometrie unveraendert (bitgleich zum heutigen Stand)", () => {
  it("Konstanten: ttl 0,12 s / size 1,0 m / height 0,9 m", () => {
    expect(FX_TTL.hit).toBe(0.12);
    expect(FX_SIZE.hit).toBe(1.0);
    expect(FX_HEIGHT.hit).toBe(0.9);
  });

  it("Slot uebernimmt ttl/size/height unveraendert (nur das Tile ist neu)", () => {
    const { slot } = hitSlot(0, 0); // aux = 0 Schaden → kein sizeGain
    expect(slot!.ttl).toBe(0.12);
    expect(slot!.size).toBe(1.0);
    expect(slot!.height).toBe(0.9);
  });

  it("Schadens-Skalierung der Groesse bleibt (sizeGain wie vorher)", () => {
    const small = hitSlot(0, 0).slot!;
    const big = hitSlot(0, 120).slot!;
    expect(big.size).toBeGreaterThan(small.size);
    expect(big.ttl).toBe(small.ttl);
    expect(big.height).toBe(small.height);
  });
});

// ── Waffen-Kennung im HIT-Event (Lane m11-render3d-hit-waffen-id, K3 c/d) ─────

describe("HIT-Waffen-Kennung → Tile/Tint (SIM_WEAPON_ID)", () => {
  it("(c) jede Basiswaffe trifft ihr *-einschlag-f0-Tile (lantern → Default)", () => {
    for (const [name, id] of Object.entries(SIM_WEAPON_ID_BY_ID)) {
      const base = FX_HIT_IMPACT_BY_WEAPON[name];
      const expected = base
        ? fxSpriteTileOf(`${base}-f0`)
        : FX_HIT_IMPACT_TILE_DEFAULT;
      expect(fxHitImpactTileForSimWeapon(id)).toBe(expected);
      expect(fxHitImpactTileForSimWeapon(id)).toBe(fxHitImpactTileForWeapon(name));
    }
    // Vertragsänderung 2026-12-02 (Lane m11-render3d-vfx-bind-frost-flegel,
    // #34635): der Auftrag ersetzt die Sticker frost-nova-ring (8) und
    // flail-kugel (1) durch frost-nova (7)/flail-swing (4) → die Einschlag-
    // Tiles folgen der Waffen-Tabelle und rücken nach hinten. Gepinnt bleibt
    // der INVARIANTE Vertrag: Basis-Einschläge lückenlos AB der Waffen-Tabelle
    // in FX_HIT_IMPACT_BASES-Reihenfolge, lantern direkt dahinter.
    const impactBase = fxSpriteTiles().length;
    expect(fxHitImpactTileForSimWeapon(SIM_WEAPON_ID.ember)).toBe(impactBase);
    expect(fxHitImpactTileForSimWeapon(SIM_WEAPON_ID.flail)).toBe(impactBase + 1);
    expect(fxHitImpactTileForSimWeapon(SIM_WEAPON_ID.frost)).toBe(impactBase + 2);
    expect(fxHitImpactTileForSimWeapon(SIM_WEAPON_ID.thorn)).toBe(impactBase + 3);
    expect(fxHitImpactTileForSimWeapon(SIM_WEAPON_ID.storm)).toBe(impactBase + 4);
    // Lane m11-render3d-hit-evo-atlas: lantern hat ein eigenes Einschlag-Tile
    // direkt hinter den 5 Basis-Einschlägen.
    expect(fxHitImpactTileForSimWeapon(SIM_WEAPON_ID.lantern)).toBe(impactBase + 5);
  });

  it("(c2) Tint je Kennung = Tint je String-ID", () => {
    for (const [name, id] of Object.entries(SIM_WEAPON_ID_BY_ID)) {
      expect(fxHitTintForSimWeapon(id)).toEqual(fxHitTintForWeapon(name));
    }
    expect(fxHitTintForSimWeapon(SIM_WEAPON_ID.frost)).not.toEqual(
      fxHitTintForSimWeapon(SIM_WEAPON_ID.flail),
    );
  });

  it("(d) unbekannte/fehlende Kennung → Default-Tile + HIT_COLOR, kein Crash", () => {
    // Prototype-Kette (reviewer-Befund, portiert in Lane m11-render3d-fx-nearest
    // K2): "toString"/"__proto__"/"constructor" sind keine Waffen — sonst
    // liefert das Record-Lookup Funktion/Object statt Tile/Tint.
    for (const name of ["toString", "__proto__", "constructor"]) {
      expect(fxHitImpactTileForWeapon(name)).toBe(FX_HIT_IMPACT_TILE_DEFAULT);
      expect(fxHitTintForWeapon(name)).toEqual(fxHitTintForWeapon(null));
    }
    for (const id of [SIM_WEAPON_ID.NONE, 0, 99, 999, -42, Number.NaN]) {
      expect(fxHitImpactTileForSimWeapon(id)).toBe(FX_HIT_IMPACT_TILE_DEFAULT);
      expect(fxHitTintForSimWeapon(id)).toEqual(fxHitTintForWeapon(null));
    }
    // HIT ohne Kennung rendert bitgleich den Vorher-Zustand (Tile 60).
    const ring = new SimEventRing();
    const fx = new FxLayer(new THREE.Scene(), ring);
    ring.pushHit(0, 1, 64, 96, 20);
    fx.update(1 / 240);
    const slot = fx.quads.find((s) => s.active);
    expect(slot!.spriteTile).toBe(FX_HIT_IMPACT_TILE_DEFAULT);
  });

  it("(d2) HIT MIT Kennung bindet im Slot das Waffen-Tile", () => {
    const ring = new SimEventRing();
    const fx = new FxLayer(new THREE.Scene(), ring);
    ring.pushHit(0, 1, 64, 96, 20, SIM_WEAPON_ID.frost);
    fx.update(1 / 240);
    const slot = fx.quads.find((s) => s.active);
    expect(slot!.spriteTile).toBe(fxSpriteTileOf("frost-einschlag-f0"));
    expect(slot!.spriteTile).not.toBe(FX_HIT_IMPACT_TILE_DEFAULT);
  });
});
