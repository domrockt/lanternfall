/**
 * Tests Lane m11-fx-light-pickups-chest (K4): pinnt die Umstellung der beiden
 * v1-Aufrufstellen auf die SSOT-Gruppe `FX_LIGHT` (src/palette.ts) —
 * `src/render3d/pickups.ts` (Glut/Glint/Sparkle) und
 * `src/systems/ChestSystem.ts` (Truhen-Glow/Pfeil/Burst) — **verhaltens-null**.
 *
 * Vertrag (Briefing):
 *  1. An den in docs/lanes/m11-fx-light-pickups-chest.md K0 belegten FX-Licht-
 *     Stellen steht keine direkte Referenz mehr (`C.<fxname>` bzw. `PAL[C.x]`).
 *  2. Die Zahlenwerte sind bitgleich zu vorher: FX_LIGHT-Ton == PAL[C.<name>>,
 *     inklusive der konkreten Ints, die in Phaser-`setTint` gehen.
 *  3. Der echte Pickup-Atlas (Browser-Pfad) benutzt exakt dieselbe Farbmenge —
 *     Readback über einen Canvas-Stub (kein WebGL, kein DOM nötig).
 *  4. `src/palette.ts` bleibt unangetastet (keine neuen Farben, PAL/C stabil).
 */
import { describe, expect, it } from "vitest";
// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt fs bereit.
import { readFileSync } from "node:fs";
// @ts-ignore — dito (node:crypto)
import { createHash } from "node:crypto";
import { C, FX_LIGHT, FX_LIGHT_MAX, PAL } from "../src/palette";
import { makePickupAtlasTexture } from "../src/render3d/pickups";

const PICKUPS_SRC = readFileSync(new URL("../src/render3d/pickups.ts", import.meta.url), "utf8");
const CHEST_SRC = readFileSync(new URL("../src/systems/ChestSystem.ts", import.meta.url), "utf8");

/**
 * Kommentare entfernen: die Doc-Texte nennen die alten Referenzen
 * („bitgleich zu vorher `C.glow`"), das ist keine Code-Referenz.
 */
function codeOnly(src: string): string {
  return src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
}
const PICKUPS_CODE = codeOnly(PICKUPS_SRC);
const CHEST_CODE = codeOnly(CHEST_SRC);

/** Slot eines Tons in FX_LIGHT ( -1 = nicht in der Gruppe ). */
function slot(name: keyof typeof C): number {
  return (FX_LIGHT as readonly number[]).indexOf(C[name]);
}
/** Wert, den der jeweilige `fxLightIndex(name)` liefert (PAL-Index). */
function fxIndex(name: keyof typeof C): number {
  return FX_LIGHT[slot(name)];
}
/** Int, den ChestSystem aus `PAL[fxLightIndex(name)]` an `setTint` gibt. */
function fxTint(name: keyof typeof C): number {
  return PAL[fxIndex(name)];
}

/** K0-Zieltabelle (vor der Umstellung gemessen): Ton → PAL-Index, Int, Hex. */
const K0_VALUES = [
  ["candleWhite", 12, 15920600, "f2edd8"],
  ["lanternWhite", 13, 16775398, "fff8e6"],
  ["flameBright", 19, 15700272, "ef9130"],
  ["amber", 20, 16758861, "ffb84d"],
  ["lantern", 21, 16766842, "ffd77a"],
  ["glow", 22, 16772784, "ffeeb0"],
] as const;

describe("FX_LIGHT ist die Quelle für FX-Licht-Töne", () => {
  it("alle in K0 verwendeten Töne liegen in FX_LIGHT (Slot >= 0) und halten den 10er-Deckel", () => {
    expect(FX_LIGHT.length).toBeLessThanOrEqual(FX_LIGHT_MAX);
    for (const [name] of K0_VALUES) {
      expect(slot(name as keyof typeof C), name).toBeGreaterThanOrEqual(0);
    }
  });

  it("fxLightIndex() liefert bitgleich den alten PAL[C.x]-Index (12/13/19/20/21/22)", () => {
    for (const [name, index, , hex] of K0_VALUES) {
      const n = name as keyof typeof C;
      expect(fxIndex(n), name).toBe(index);
      expect(fxIndex(n), name).toBe(C[n]); // identischer PAL-Index wie vorher
      expect(PAL[fxIndex(n)].toString(16).padStart(6, "0"), name).toBe(hex);
    }
  });

  it("ChestSystem-Tints sind bitgleich: lantern 16766842, amber 16758861 (Phaser-setTint-Int)", () => {
    expect(fxTint("lantern")).toBe(16766842);
    expect(fxTint("amber")).toBe(16758861);
  });

  /**
   * K3-Readback je Stelle: die Testnamen tragen die GEMESSENEN Werte, damit
   * `vitest --reporter=json --outputFile=…` sie als maschinenlesbaren Beleg
   * (JSON) ausgibt — Beleg: ~/games/.evidence/m11-fx-light-pickups-chest/.
   */
  it.each(
    K0_VALUES.map(([name, expectedIndex, expectedInt]) => {
      const idx = fxIndex(name as keyof typeof C);
      return [name, idx, PAL[idx].toString(16).padStart(6, "0"), expectedIndex, expectedInt] as const;
    }),
  )("Messwert %s: FX_LIGHT-Index %i (0x%s) == Vorher-Index %i / Int %i", (name, idx, hex, expectedIndex, expectedInt) => {
    expect(idx, `${name} Index`).toBe(expectedIndex);
    expect(PAL[idx], `${name} Int`).toBe(expectedInt);
    expect(hex, `${name} Hex`).toBe(String(expectedInt.toString(16).padStart(6, "0")));
  });

  /**
   * Reviewer-Auflage (S2): der alte Test verglich `PAL[index]` mit `PAL[C[name]]`
   * — tautologisch (`index === C[name]`). Hier steht der 32er-PAL byte-weise als
   * Literal: jede Palette-Änderung fällt auf. `src/palette.ts` ist in dieser Lane
   * tabu, der Pin schützt genau das.
   */
  it("kein Tuning: PAL ist bytegleich (alle 32 Töne literal gepinnt)", () => {
    const expected =
      "06070c,0a0e16,101724,17202e,1e2a3a,2a3547,3a4a5c,4e5f6e,6b7c86,8fa0a6,b8c4c2,d9ddcd," +
      "f2edd8,fff8e6,2b1410,4d2214,7a331a,a84a21,cf6b26,ef9130,ffb84d,ffd77a,ffeeb0," +
      "3d1220,7a1f2e,b8303f,e4574d,ff8a6b,16261e,22382a,3d5a38,6f9b58";
    expect(PAL.length).toBe(32);
    expect(PAL.map((v) => v.toString(16).padStart(6, "0")).join(",")).toBe(expected);
    // C muss weiter auf genau diese Indizes zeigen (Reihenfolge 0..31).
    expect(Object.values(C)).toEqual([...Array(32).keys()]);
  });
});

describe("pickups.ts: FX-Licht-Stellen referenzieren FX_LIGHT", () => {
  it("Glut/Glint/Sparkle laufen über fxLightIndex()", () => {
    expect(PICKUPS_CODE).toContain('const halo = fxLightIndex("glow");');
    expect(PICKUPS_CODE).toContain('const sparkle = fxLightIndex("candleWhite");');
    expect(PICKUPS_CODE).toContain('const glow = fxLightIndex("glow");');
    expect(PICKUPS_CODE).toContain('const flame = fxLightIndex("flameBright");');
    expect(PICKUPS_CODE).toContain('const white = fxLightIndex("lanternWhite");');
    expect(PICKUPS_CODE).toContain('C.fogBlue, fxLightIndex("candleWhite"))');
    expect(PICKUPS_CODE).toContain('C.flame, fxLightIndex("lanternWhite"))');
    expect(PICKUPS_CODE).toContain('C.blood, fxLightIndex("candleWhite"))');
    // 9 Glow-Referenzen (Halo-Lines + Herz-Ring) + 3 Sparkle + 2 Glint + 1 Flamme
    expect((PICKUPS_CODE.match(/fxLightIndex\(/g) ?? []).length).toBe(9);
  });

  it("keine direkte Referenz auf FX-Licht-Namen mehr (Glut/Glint/Sparkle)", () => {
    for (const name of ["glow", "candleWhite", "lanternWhite", "flameBright"]) {
      expect(PICKUPS_CODE, `C.${name}`).not.toMatch(new RegExp(`\\bC\\.${name}\\b`));
    }
  });

  it("Albedo/Toon-Facetten bleiben bewusst C.x (kein FX-Licht)", () => {
    expect(PICKUPS_CODE).toContain("const body = C.lantern;");
    expect(PICKUPS_CODE).toContain("const shade = C.flame;");
    expect(PICKUPS_CODE).toContain("const deep = C.emberOrange;");
    expect(PICKUPS_CODE).toContain("const body = C.crimson;");
    expect(PICKUPS_CODE).toContain("const hot = C.hotRed;");
  });
});

describe("ChestSystem.ts: Truhen-Glow/Pfeil/Burst referenzieren FX_LIGHT", () => {
  it("0 direkte PAL[C.-Referenzen in der Datei", () => {
    expect(CHEST_CODE).not.toMatch(/PAL\[C\./);
  });

  it("die 3 Tint-Stellen laufen über PAL[fxLightIndex(...)]", () => {
    expect(CHEST_CODE).toContain('.setTint(PAL[fxLightIndex("lantern")])'); // Randpfeil (ADD)
    expect(CHEST_CODE).toContain('.setTint(PAL[fxLightIndex("amber")])'); // Truhen-Glow (ADD)
    expect(CHEST_CODE).toContain(
      '.setTint(spec.kind === "spark" ? PAL[fxLightIndex("lantern")] : PAL[fxLightIndex("amber")])',
    );
    expect((CHEST_CODE.match(/PAL\[fxLightIndex\(/g) ?? []).length).toBe(4); // 1 Pfeil + 1 Glow + 2 Burst-Zweige
  });
});

/**
 * Helfer-Block beider Dateien (ab `type FxLightName`) — Reviewer S4: solange
 * `palette.ts` (tabu) keine Namenssicht exportiert, dürfen die zwei Kopien nicht
 * auseinanderlaufen.
 */
function helperBlock(src: string): string {
  const start = src.indexOf("type FxLightName = {");
  const marker = "return FX_LIGHT[slot];";
  const end = src.indexOf(marker, start);
  return src.slice(start, end + marker.length).replace(/\s+/g, " ").trim();
}

describe("Helfer-Konsistenz (Duplikat bis zur Namenssicht in palette.ts)", () => {
  it("fxLightIndex() ist in pickups.ts und ChestSystem.ts bytegleich", () => {
    const a = helperBlock(PICKUPS_SRC);
    const b = helperBlock(CHEST_SRC);
    expect(a.length).toBeGreaterThan(120);
    expect(a).toBe(b);
    expect(a).toContain("FX_LIGHT as readonly number[]).indexOf(C[name]");
  });
});

describe("Pickup-Atlas Readback: gleiche Farbmenge wie vorher", () => {
  /**
   * Canvas-Stub: sammelt jede `fillStyle`-Zuweisung (= `css(i)` der Palette) in
   * Reihenfolge. Kein WebGL/DOM nötig — der Atlas-Pfad ist reines 2D-Zeichnen.
   */
  function readAtlasColors(): number[] {
    const colors: number[] = [];
    let fill = "#000000";
    const ctx: Record<string, unknown> = { imageSmoothingEnabled: false, fillRect: () => {} };
    Object.defineProperty(ctx, "fillStyle", {
      get: () => fill,
      set: (v: string) => {
        fill = String(v);
        colors.push(parseInt(fill.replace("#", ""), 16));
      },
    });
    const canvas = { width: 0, height: 0, getContext: () => ctx };
    const g = globalThis as { document?: unknown };
    const prev = g.document;
    g.document = { createElement: () => canvas };
    try {
      makePickupAtlasTexture();
    } finally {
      g.document = prev;
    }
    return colors;
  }

  it("Atlas benutzt nur PAL-Farben und enthält alle FX-Licht-Töne der Pickups", () => {
    const colors = readAtlasColors();
    expect(colors.length).toBeGreaterThan(100);
    // Nur Palettenfarben (Regel: im Bild nur PAL).
    for (const c of colors) expect(PAL as readonly number[]).toContain(c);
    // Die umgestellten FX-Licht-Töne sind alle im Atlas (Glut/Glint/Sparkle).
    for (const name of ["glow", "candleWhite", "lanternWhite", "flameBright"]) {
      expect(colors, name).toContain(PAL[C[name as keyof typeof C]]);
    }
  });

  it("Atlas-Farbsequenz ist eingefroren (Reihenfolge + Pixel-Operationen, nicht nur Menge)", () => {
    const colors = readAtlasColors();
    const seq = colors.map((c) => c.toString(16).padStart(6, "0")).join(",");
    // Vertragsänderung (Lane m11-render3d-pickups-herz-optik, K2, #34616):
    // der Pin war die Farbfolge des ALTEN Herz-Sprites (532 fillRects). Das
    // Rezept „lantern-heart“ wird laut AD-Befund #34235 bewusst neu gezeichnet
    // (Lappen/Kerbe/Spitze, Deckel/Bodenband weg, Halo generiert) → 584 Ops.
    // K3-Nachbesserung (#34617): die 2 diagonalen Innen-Glow-Texel lasen im
    // 3D-Render als freistehende gelbe Blöcke → entfernt, Streiflicht als
    // 1-Texel-Kante → 580 Ops. FarbMENGE bleibt unverändert (Test unten).
    // K1 dieser Lane (#34938): Kerbe 3 Zeilen tief + Flamme 1 Texel am Grund
    // (−1 Flame-Op, −2 Körper-Texel in der Kerbenzeile) → 577 Ops; der
    // Farbmengen-Vertrag (unten) ist unverändert.
    expect(colors.length).toBe(577);
    // Eingefrorener Lauf (m11-render3d-pickups-herz-feinschliff K1, 2026-12-02):
    expect(createHash("sha256").update(seq).digest("hex")).toBe(
      "d1d76442601e0f369853191c6a7cf99335df5b9d113304a03e852158a73b9171",
    );
  });

  it("Atlas-Farbmenge == Vorher-Menge (bitgleich, deterministisch)", () => {
    const a = readAtlasColors();
    const b = readAtlasColors();
    expect(a).toEqual(b); // deterministisch (kein Zufall im Atlas)
    const set = [...new Set(a)].sort((x, y) => x - y);
    // Erwartete Menge = exakt die Palette-Ints der 5 Atlas-Zellen (K0-Stand).
    // K2 dieser Lane (#34939): der Halo-Schattenrand des Herzens ist von
    // `flame` auf `emberShadow` umgestellt (warme Kante auf der Schattenseite)
    // → exakt EIN Ton mehr. `flame` bleibt enthalten (Medium-Gem-Schatten).
    const expected = [
      PAL[C.bone], PAL[C.boneLight], PAL[C.fogBlue], PAL[C.candleWhite],
      PAL[C.amber], PAL[C.lantern], PAL[C.flame], PAL[C.lanternWhite],
      PAL[C.crimson], PAL[C.hotRed], PAL[C.blood], PAL[C.glow],
      PAL[C.flameBright], PAL[C.emberOrange], PAL[C.emberShadow],
    ];
    expect(set).toEqual([...new Set(expected)].sort((x, y) => x - y));
  });
});
