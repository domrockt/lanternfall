/**
 * Lane m11-gfx-ladezeit-bake — Guard-Tests fuer die Kaltstart-Fixes.
 *
 * K2: atlas.ts ersetzt den Pixel-Hash (getImageData je Frame, ~2 s Kaltstart
 * auf dem Redmi Pad) durch einen Inventar-Hash (Quell-Identitaet + Cut-Rect).
 * Diese Tests pinnen die reine Duplikat-Auswahl `dedupeBySourceHash`:
 * Identische Inventar-Identitaet + gleiche Region -> Alias; verschiedene
 * Canvas-Instanzen mit (bekannt) identischen Pixeln werden NICHT mehr
 * dedupliziert (dokumentierte Einschraenkung, 9 FX-Folgeframe-Paare); ohne
 * lesbare Identitaet -> nie dedupliziert.
 *
 * K3: gen-fx.ts backt die FX-Frames zur Build-Zeit (fx-bake-data.ts, generiert
 * von scripts/m11-gfx-ladezeit-bake-bake.mjs). Diese Tests pinnen, dass die
 * gebackenen Daten inhaltlich IDENTISCH mit der prozeduralen Spec
 * (fxFrameSpecs) sind — aendert sich eine FX-Form ohne Neubake, schlaegt der
 * Test an. Der Kaltstart rechnet dadurch keine Frames mehr.
 */
import { describe, expect, it } from "vitest";
// @ts-ignore — Node-Typen stellt Vitest bereit (Muster: acceptance-doc-lint.test.ts).
import { readFileSync } from "node:fs";
import { dedupeBySourceHash, packAtlas, type AtlasFrameRect } from "../src/gfx/atlas";
import {
  EVOLUTION_SIGNATURE_IDS,
  fxFrameSpecs,
  fxSpecsVersionJson,
  signatureTextureKey,
  SIGNATURE_FRAME_COUNT,
  WEAPON_SHOT_SIGNATURES,
} from "../src/gfx/gen-fx";

const size = (key: string, w = 8, h = 8) => ({ key, w, h });

interface FxBakedDef {
  w: number;
  h: number;
  /** Ein String je Frame; "|" trennt Zeilen, "." = transparent. */
  rows: string[];
}

interface FxBakeData {
  version: string;
  specs: Record<string, FxBakedDef>;
  sigFalse: Record<string, FxBakedDef>;
}

/** Das gebackene Asset (gleiche Datei, die gen-fx.ts per fetch laedt). */
function loadFxBake(): FxBakeData {
  return JSON.parse(readFileSync("public/gen/fx-bake.json", "utf8")) as FxBakeData;
}

interface FxDef {
  w: number;
  h: number;
  frames: string[][];
}

/** Gebackene Zeilen ("|" = Zeilentrenner) zurueck zu Zeilen-Arrays. */
function unpackBaked(def: FxBakedDef): FxDef {
  return { w: def.w, h: def.h, frames: def.rows.map((r) => r.split("|")) };
}

function unpackAll(record: Record<string, FxBakedDef>): Record<string, FxDef> {
  const out: Record<string, FxDef> = {};
  for (const [key, def] of Object.entries(record)) out[key] = unpackBaked(def);
  return out;
}

describe("dedupeBySourceHash (K2: Inventar-Hash statt Pixel-Hash)", () => {
  it("gleiche Quell-Identitaet + gleiche Region -> Alias teilt das kanonische Rect", () => {
    const sizes = [size("a"), size("b"), size("c")];
    const hashes = new Map([
      ["a", "c1|0,0,8x8"],
      ["b", "c1|0,0,8x8"],
      ["c", "c2|0,0,8x8"],
    ]);
    const { packSizes, aliasOf } = dedupeBySourceHash(sizes, (k) => hashes.get(k) ?? null);
    expect(packSizes.map((s) => s.key)).toEqual(["a", "c"]);
    expect(aliasOf.get("b")).toBe("a");
    expect(aliasOf.has("c")).toBe(false);
  });

  it("verschiedene Canvas-Instanzen mit identischen Pixeln werden NICHT dedupliziert (dokumentierte K2-Einschraenkung)", () => {
    // Alter Pixel-Hash: fx_ash/fx_ash_2 teilten sich eine Zelle. Der Inventar-
    // Hash erkennt verschiedene Quell-Instanzen nicht mehr -> beide packen.
    const sizes = [size("fx_ash"), size("fx_ash_2")];
    const hashes = new Map([
      ["fx_ash", "c1|0,0,5x5"],
      ["fx_ash_2", "c2|0,0,5x5"],
    ]);
    const { packSizes, aliasOf } = dedupeBySourceHash(sizes, (k) => hashes.get(k) ?? null);
    expect(packSizes.map((s) => s.key)).toEqual(["fx_ash", "fx_ash_2"]);
    expect(aliasOf.size).toBe(0);
  });

  it("unterschiedliche Cut-Regionen derselben Quelle sind keine Duplikate", () => {
    const sizes = [size("sheet_a"), size("sheet_b")];
    const hashes = new Map([
      ["sheet_a", "c1|0,0,8x8"],
      ["sheet_b", "c1|8,0,8x8"],
    ]);
    const { packSizes, aliasOf } = dedupeBySourceHash(sizes, (k) => hashes.get(k) ?? null);
    expect(packSizes).toHaveLength(2);
    expect(aliasOf.size).toBe(0);
  });

  it("null-Hash (keine lesbare Quell-Identitaet) wird nie dedupliziert", () => {
    const sizes = [size("img_a"), size("img_b")];
    const { packSizes, aliasOf } = dedupeBySourceHash(sizes, () => null);
    expect(packSizes).toHaveLength(2);
    expect(aliasOf.size).toBe(0);
  });

  it("kanonischer Frame ist der ERSTE in der (sortierten) Eingabe — deterministisch", () => {
    const sizes = [size("z"), size("m"), size("a")];
    const { packSizes, aliasOf } = dedupeBySourceHash(sizes, () => "c1|0,0,8x8");
    expect(packSizes.map((s) => s.key)).toEqual(["z"]);
    expect([...aliasOf.entries()].sort()).toEqual([
      ["a", "z"],
      ["m", "z"],
    ]);
  });

  it("Aliase registrieren dasselbe Rect wie ihr kanonischer Frame (Pack-Semantik unveraendert)", () => {
    // 1 kanonischer Frame + 1 Alias -> genau EIN gepacktes Rect; der Alias
    // erhaelt im buildRuntimeAtlas exakt dieses Rect (siehe Zell-Alias-Pfad).
    const sizes = [size("kanon", 16, 16), size("alias", 16, 16)];
    const hashes = new Map([
      ["kanon", "c1|0,0,16x16"],
      ["alias", "c1|0,0,16x16"],
    ]);
    const { packSizes } = dedupeBySourceHash(sizes, (k) => hashes.get(k) ?? null);
    const packed = packAtlas(packSizes);
    const rects: AtlasFrameRect[] = packed.frames;
    expect(rects).toHaveLength(1);
    expect(rects[0].key).toBe("kanon");
  });
});

// ---------------------------------------------------------------------------
// K3: Build-Time-Bake der FX-Frames (fx-bake-data.ts == fxFrameSpecs).
// ---------------------------------------------------------------------------

describe("FX-Bake (K3: FX-Frames nur einmal rechnen)", () => {
  const specTrue = fxFrameSpecs(true);
  const specFalse = fxFrameSpecs(false);
  const FX_BAKE = loadFxBake();

  function diffOfSpecs(): Record<string, FxDef> {
    const diff: Record<string, FxDef> = {};
    for (const [key, def] of Object.entries(specFalse)) {
      const t = specTrue[key];
      if (JSON.stringify(t) !== JSON.stringify(def)) diff[key] = def;
    }
    return diff;
  }

  it("gebackene specs sind inhaltlich identisch mit fxFrameSpecs(true)", () => {
    expect(unpackAll(FX_BAKE.specs)).toEqual(specTrue);
  });

  it("gebackene sigFalse == Diff der Specs (nur wirklich unterschiedliche Keys, aktuell fx_bolt)", () => {
    const diff: Record<string, FxDef> = {};
    for (const [key, def] of Object.entries(specFalse)) {
      const t = specTrue[key];
      expect(t, `Key nur in sigFalse: ${key}`).toBeDefined();
      if (JSON.stringify(t) !== JSON.stringify(def)) diff[key] = def;
    }
    expect(unpackAll(FX_BAKE.sigFalse)).toEqual(diff);
    // Keys nur in sigTrue muessen genau die 4 Shot-Overrides sein (existieren
    // ohne Signaturen nicht als FX-Textur; das Basis-Grid aus SPRITE_GRIDS
    // bleibt) — sie werden nie als sigFalse-Diff gebacken.
    const onlyTrue = Object.keys(specTrue).filter((key) => !specFalse[key]).sort();
    expect(onlyTrue).toEqual(["flail_ball", "orb_lantern", "projectile_ember", "projectile_ice"]);
  });

  it("FX_BAKE_VERSION pinnt den Spec-Inhalt (Neubake-Pflicht bei jeder FX-Aenderung)", () => {
    expect(FX_BAKE.version).toBe(fxSpecsVersionJson(specTrue, diffOfSpecs()));
  });

  it("alle gebackenen Zeichen sind Paletten-Indices (0-9 a-v) oder Transparenz-Punkt", () => {
    const ok = /^[.0-9a-v]*$/;
    for (const def of Object.values(FX_BAKE.specs)) {
      for (const frame of def.rows) {
        for (const row of frame.split("|")) expect(ok.test(row), row.slice(0, 40)).toBe(true);
      }
    }
  });

  it("Shot-Signatur-Overrides sind Teil der Spec (Waffen-Shots bleiben gepinnt)", () => {
    for (const sig of Object.values(WEAPON_SHOT_SIGNATURES)) {
      const baked = FX_BAKE.specs[sig.texture];
      expect(baked, sig.texture).toBeDefined();
      expect(baked.w).toBe(sig.w);
      expect(baked.h).toBe(sig.h);
      expect(baked.rows[0].split("|")).toEqual(sig.rows);
    }
  });

  it("Evo-Signaturen vollständig gebacken (hit+death je Evolution, 4 Frames)", () => {
    for (const id of EVOLUTION_SIGNATURE_IDS) {
      for (const kind of ["hit", "death"] as const) {
        const def = FX_BAKE.specs[signatureTextureKey(id, kind)];
        expect(def, `${id}/${kind}`).toBeDefined();
        expect(def.rows).toHaveLength(SIGNATURE_FRAME_COUNT);
      }
    }
  });
});
