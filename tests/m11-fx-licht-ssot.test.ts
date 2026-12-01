/**
 * tests/m11-fx-licht-ssot.test.ts — Lane m11-render3d-fx-licht-ssot (K2, #33368).
 *
 * Wächter für den EINEN v2-FX-Licht-SSOT (src/render3d/fxLights.ts):
 *  (a) WERTE-PIN: die drei Werte sind byte-/gain-exakt wie vor der Lane
 *      (0x59ffe6, 0x59ffe6, {3.2,3.5,3.9}) — inklusive Re-Export-Kette der
 *      Aufrufer (props.ts / water.ts / propsGltf.ts), damit kein zweiter
 *      Definitionsort entsteht.
 *  (b) QUELL-SCAN über src/render3d/**: jedes `0x`-RGB-Literal (6 Hex-Stellen)
 *      außerhalb von fxLights.ts muss in der begründeten Allowlist stehen.
 *      Ein NEUES Streu-Literal macht diesen Test rot (Rotlauf im Commit-Text
 *      der Karte belegt). Kommentare zählen nicht (Doku ≠ Code).
 *  (c) ABLEITUNG: PAL-Basiston + benannte Hue/Sat/Level-Konstanten ergeben
 *      exakt den gepinnten Wert; kein PAL-Ton liegt im Türkis-Licht-Korridor
 *      (die Licht-Ausnahme ist damit belegt, nicht behauptet).
 *  (d) DETERMINISMUS: fxLights.ts enthält keine Zufalls-/Zeitquelle.
 */
// @ts-ignore — node:fs ohne @types/node im Projekt (Muster render3d-shader-wrap-rest)
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { PAL, C } from "../src/palette";
import {
  FX_LIGHT_V2,
  FX_LIGHT_V2_BASIS,
  FX_LIGHT_V2_HUE_DEG,
  FX_LIGHT_V2_LEVEL,
  FX_LIGHT_V2_SAT,
  hsvToRgbHex,
} from "../src/render3d/fxLights";
import { PROP_PILZ_EMISSIVE } from "../src/render3d/props";
import { MUSHROOM_MIRROR_COLOR } from "../src/render3d/water";
import { PROP_GEROELL_LICHT } from "../src/render3d/propsGltf";

const ROOT = new URL("../src/render3d/", import.meta.url);
const read = (file: string) => readFileSync(new URL(file, ROOT), "utf8");

/** Block- und Zeilenkommentare entfernen (Doku-Hex ist kein Code-Literal). */
function codeOnly(src: string): string {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .split("\n")
    .map((l) => l.replace(/\/\/.*$/, ""))
    .join("\n");
}

const HEX6 = /0x[0-9a-fA-F]{6}\b/g;

/** Gefundene RGB-Literale je Datei (kommentarfrei, eindeutig, sortiert). */
function scanHexLiterals(): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const f of (readdirSync(ROOT) as string[]).filter((n: string) => n.endsWith(".ts")).sort()) {
    const src = codeOnly(read(f));
    const hits = [...new Set((src.match(HEX6) ?? []).map((h) => h.toLowerCase()))].sort();
    if (hits.length) out[`src/render3d/${f}`] = hits;
  }
  return out;
}

/**
 * Allowlist = Ist-Stand der Fremd-/Rest-Stellen, JEDE mit Grund. Der Guard
 * verhindert damit NEUE Streu-Literale; die Altlasten sind als Folgebedarf in
 * docs/lanes/m11-render3d-fx-licht-ssot.md gelistet. Bewusste Grenze: ein
 * zusätzliches Literal mit einem hier schon erlaubten Wert bleibt grün —
 * Menge je Datei ist deshalb im Pin fixiert (Werte-Liste, kein Regex).
 */
const ALLOWLIST: Record<string, { values: string[]; reason: string }> = {
  "src/render3d/bosses.ts": {
    values: ["0x565c66", "0x59ffe6", "0xffb84d"],
    reason:
      "FREMDER CLAIM (Bosse-Lane): Klöppel-Kontur 0x565c66, Klöppel-Emissive 0xffb84d (= PAL[20] amber), MOOR_QUEEN_GLOW_COLOR 0x59ffe6 = derselbe Türkis-Licht-Ton als DRITTE Kopie → Folgebedarf in der Lane-Doku (soll FX_LIGHT_V2.mushroomMirror importieren).",
  },
  "src/render3d/chest.ts": {
    values: ["0x000000", "0x0000ff", "0x00ff00", "0xff0000", "0xffff00", "0xffffff"],
    reason:
      "Render-to-Mask-KANAL-IDs (0xff0000/0x00ff00/0x0000ff/0xffff00 = Maske body/lid/emissive/trim), KEINE Bildfarben; 0xffffff/0x000000 = Light-/Clear-Defaults.",
  },
  "src/render3d/eliteRim.ts": {
    values: ["0xa8bfff"],
    reason:
      "Mond-Rim-Kante (kühles Blau) — bewusst außerhalb der Albedo-Palette, eigener Effekt-Ton der Rim-Lane; kein FX-Licht-Ton dieser Lane.",
  },
  "src/render3d/hero.ts": {
    values: ["0x9aa0a8"],
    reason: "Held-Rim/Kontur-Ton (eigene Konstante der Hero-Lane), kein FX-Licht.",
  },
  "src/render3d/lights.ts": {
    values: ["0x59ffe6", "0x8fa0a6"],
    reason:
      "FREMDER CLAIM (m11-render3d-mondboden-hemm, gestartet 17:38Z): WISP_LIGHT_COLOR = 0x59ffe6 (vierte Kopie des Türkis-Tons) und 0x8fa0a6 (= PAL[9] paleMist als Literal im Glint). Folgebedarf: beide auf fxLights/PAL ziehen, Karte wird nach Claim-Freigabe angelegt.",
  },
  "src/render3d/props.ts": {
    values: ["0x000000", "0x62d6cc", "0x7e8899", "0x8a948e", "0xb08868", "0xb0b0b0"],
    reason:
      "Albedo-Ziel-/Nacht-Tint-Töne der Requisiten-Lane (PROP_ZIEL_PILZ_HUT/STEIN/HOLZ, PROP_NIGHT_TINT, 0xb0b0b0-Fallback) + 0x000000 = Emissive-Default. Kein FX-Licht; Migrationskandidaten für PAL-Indizes (Folgebedarf).",
  },
  "src/render3d/propsGltf.ts": {
    values: ["0x000000", "0x7a4a2a", "0xffffff"],
    reason:
      "0x7a4a2a = EXTRA_BRONZE_ZIEL (Extras-Bronze-Ton der Props-Lane), 0x000000 = Emissive-Default, 0xffffff = Material-Grundfarbe (Farbe steckt im Vertex-Color). Kein FX-Licht.",
  },
  "src/render3d/sprites.ts": {
    values: ["0x000000", "0xffffff"],
    reason: "Neutral-Schwarz/Weiß (Sprite-/Sampler-Defaults), keine Palettenfarbe.",
  },
  "src/render3d/water.ts": {
    values: ["0x101724", "0x3a4a5c"],
    reason:
      "Wasser-Tief/Nebel-Kopie aus PAL (0x101724 = PAL[2] night, 0x3a4a5c = PAL[6] fogBlue) als lokale Literale. Kein FX-Licht, aber PAL-Duplikat → Folgebedarf (auf PAL[C.night]/PAL[C.fogBlue] ziehen).",
  },
};

const hsv = (hex: number) => {
  const r = ((hex >> 16) & 255) / 255;
  const g = ((hex >> 8) & 255) / 255;
  const b = (hex & 255) / 255;
  const mx = Math.max(r, g, b);
  const mn = Math.min(r, g, b);
  const d = mx - mn;
  let h = 0;
  if (d > 1e-9) {
    if (mx === r) h = 60 * (((g - b) / d) % 6);
    else if (mx === g) h = 60 * ((b - r) / d + 2);
    else h = 60 * ((r - g) / d + 4);
  }
  if (h < 0) h += 360;
  return { h, s: mx > 1e-9 ? d / mx : 0, v: mx };
};

describe("m11-fx-licht-ssot (a) Werte-Pin: v2-FX-Licht unverändert", () => {
  it("pilzEmissive + mushroomMirror = 0x59ffe6 (Türkis-Korridor, byte-exakt wie vor der Lane)", () => {
    expect(FX_LIGHT_V2.pilzEmissive).toBe(0x59ffe6);
    expect(FX_LIGHT_V2.mushroomMirror).toBe(0x59ffe6);
    expect(FX_LIGHT_V2.pilzEmissive).toBe(FX_LIGHT_V2.mushroomMirror);
  });

  it("geroellLicht = {3.2,3.5,3.9} (kühler Gain, b > g > r)", () => {
    expect(FX_LIGHT_V2.geroellLicht).toEqual({ r: 3.2, g: 3.5, b: 3.9 });
    expect(FX_LIGHT_V2.geroellLicht.b).toBeGreaterThan(FX_LIGHT_V2.geroellLicht.g);
    expect(FX_LIGHT_V2.geroellLicht.g).toBeGreaterThan(FX_LIGHT_V2.geroellLicht.r);
  });

  it("Re-Export-Kette: Aufrufer tragen exakt den SSOT-Wert (kein zweiter Definitionsort)", () => {
    expect(PROP_PILZ_EMISSIVE).toBe(FX_LIGHT_V2.pilzEmissive);
    expect(MUSHROOM_MIRROR_COLOR).toBe(FX_LIGHT_V2.mushroomMirror);
    expect(PROP_GEROELL_LICHT).toEqual(FX_LIGHT_V2.geroellLicht);
  });

  it("Aufrufer-Quelltext enthält KEIN Türkis-Hex-Literal mehr (props/water/propsGltf)", () => {
    for (const f of ["props.ts", "water.ts", "propsGltf.ts"]) {
      expect(codeOnly(read(f)), f).not.toMatch(/0x59ffe6/i);
    }
  });
});

describe("m11-fx-licht-ssot (b) Quell-Scan: keine neuen 0x-RGB-Literale in src/render3d/**", () => {
  it("Ist-Inventar entspricht exakt der begründeten Allowlist (neues Literal = rot)", () => {
    const found = scanHexLiterals();
    const files = Object.keys(found).sort();
    expect(files).toEqual(Object.keys(ALLOWLIST).sort());
    for (const f of files) {
      expect(found[f], `${f}: Werte-Liste (neuer Wert = neuer Streu-Ort)`).toEqual(
        [...ALLOWLIST[f].values].sort(),
      );
      expect(ALLOWLIST[f].reason.length, `${f}: Allowlist braucht einen Grund`).toBeGreaterThan(20);
    }
  });

  it("fxLights.ts ist der einzige Definitionsort: 0x59ffe6 im CODE nur bei den fremden Claims", () => {
    const hits: string[] = [];
    for (const f of (readdirSync(ROOT) as string[]).filter((n: string) => n.endsWith(".ts"))) {
      if (/0x59ffe6/i.test(codeOnly(read(f)))) hits.push(`src/render3d/${f}`);
    }
    // lights.ts + bosses.ts = fremder Claim (Allowlist oben, Folgebedarf Doku).
    expect(hits).toEqual(["src/render3d/bosses.ts", "src/render3d/lights.ts"]);
    expect(hits).not.toContain("src/render3d/fxLights.ts");
    expect(hits).not.toContain("src/render3d/props.ts");
    expect(hits).not.toContain("src/render3d/water.ts");
  });
});

describe("m11-fx-licht-ssot (c) Ableitung: PAL-Basiston + benannte Konstanten", () => {
  it("hsvToRgbHex(171°, 0.65, 1.0) = 0x59ffe6 (byte-exakt)", () => {
    expect(hsvToRgbHex(FX_LIGHT_V2_HUE_DEG, FX_LIGHT_V2_SAT, FX_LIGHT_V2_LEVEL)).toBe(0x59ffe6);
    expect(FX_LIGHT_V2.pilzEmissive).toBe(
      hsvToRgbHex(FX_LIGHT_V2_HUE_DEG, FX_LIGHT_V2_SAT, FX_LIGHT_V2_LEVEL),
    );
  });

  it("Basiston ist PAL[C.mist] und NICHT der Licht-Ton (Ausnahme ist sichtbar)", () => {
    expect(FX_LIGHT_V2_BASIS).toBe(PAL[C.mist]);
    expect(FX_LIGHT_V2_BASIS).not.toBe(FX_LIGHT_V2.pilzEmissive);
    const basis = hsv(FX_LIGHT_V2_BASIS);
    const licht = hsv(FX_LIGHT_V2.pilzEmissive);
    expect(licht.v).toBe(1); // volle Lichtstufe
    expect(basis.v).toBeLessThan(0.6); // Albedo-Ton, kein Licht
    expect(Math.abs(licht.h - FX_LIGHT_V2_HUE_DEG)).toBeLessThan(1);
  });

  it("kein PAL-Ton liegt im Türkis-LICHT-Korridor (Hue 150–200°, sat ≥ 0.35, v ≥ 0.6)", () => {
    const treffer = PAL.filter((p) => {
      const { h, s, v } = hsv(p);
      return h >= 150 && h <= 200 && s >= 0.35 && v >= 0.6;
    });
    expect(treffer).toEqual([]);
  });

  it("Konstanten sind empfindlich: Hue/Sat-Drift ergibt einen anderen Wert (Pin ist echt)", () => {
    expect(hsvToRgbHex(FX_LIGHT_V2_HUE_DEG + 4, FX_LIGHT_V2_SAT, FX_LIGHT_V2_LEVEL)).not.toBe(0x59ffe6);
    expect(hsvToRgbHex(FX_LIGHT_V2_HUE_DEG, FX_LIGHT_V2_SAT - 0.08, FX_LIGHT_V2_LEVEL)).not.toBe(0x59ffe6);
    expect(hsvToRgbHex(FX_LIGHT_V2_HUE_DEG, FX_LIGHT_V2_SAT, FX_LIGHT_V2_LEVEL - 0.1)).not.toBe(0x59ffe6);
  });
});

describe("m11-fx-licht-ssot (d) Determinismus", () => {
  it("fxLights.ts enthält keine Zufalls- oder Zeitquelle", () => {
    const code = codeOnly(read("fxLights.ts"));
    expect(code).not.toMatch(/Math\.random/);
    expect(code).not.toMatch(/Date\.now|new Date\(/);
    expect(code).not.toMatch(/performance\.now/);
  });

  it("Ableitung ist rein: 3 Aufrufe liefern denselben Wert", () => {
    const a = hsvToRgbHex(FX_LIGHT_V2_HUE_DEG, FX_LIGHT_V2_SAT, FX_LIGHT_V2_LEVEL);
    const b = hsvToRgbHex(FX_LIGHT_V2_HUE_DEG, FX_LIGHT_V2_SAT, FX_LIGHT_V2_LEVEL);
    const c = hsvToRgbHex(FX_LIGHT_V2_HUE_DEG, FX_LIGHT_V2_SAT, FX_LIGHT_V2_LEVEL);
    expect(a).toBe(b);
    expect(b).toBe(c);
  });
});
