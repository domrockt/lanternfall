/**
 * tests/palette-fx-licht-gruppe.test.ts — Lane m11-palette-fx-licht-gruppe (K3).
 *
 * Vertrag (Vorgabe/Team 2026-12-01, Option b zu Teamchat `073dab`):
 * FX-Lichtfarben sind EINE Gruppe `FX_LIGHT` in `src/palette.ts`, maximal
 * 10 Töne, abgeleitet aus `PAL` (keine neuen Hex-Werte, kein Tuning/Rebake).
 * Doku: docs/lanes/m11-palette-fx-licht-gruppe.md.
 *
 * Gepinnt:
 *  a) Gruppe existiert, ist nicht leer und hält FX_LIGHT_MAX (=10) ein.
 *  b) Jeder Eintrag ist ein gültiger PAL-Index mit echtem 0xRRGGBB-Wert und
 *     kommt genau einmal vor (keine Dubletten).
 *  c) Quell-Pin: in `src/palette.ts` steht außerhalb des `PAL`-Blocks KEIN
 *     Hex-Farbtoken — es gibt also keine zweite, „wilde" FX-Licht-Farbe neben
 *     der Gruppe. Zusätzlich liegt der FX_LIGHT-Block über PAL-Indizes vor
 *     (kein 0x im Gruppencode selbst).
 *  d) Rollen-Pin: die 9 gewählten Töne sind unverändert (12/13/16–22); 14
 *     emberShadow und 15 emberDark bleiben bewusst draußen (Schatten/Material).
 */
import { describe, expect, it } from "vitest";
// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt fs/url bereit.
import { readFileSync } from "node:fs";
// @ts-ignore
import { fileURLToPath } from "node:url";
import { C, FX_LIGHT, FX_LIGHT_MAX, PAL } from "../src/palette";

const read = (rel: string) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), "utf8");

describe("palette FX_LIGHT-Gruppe", () => {
  it("a) existiert, ist nicht leer und hat <= FX_LIGHT_MAX (10) Einträge", () => {
    expect(Array.isArray(FX_LIGHT)).toBe(true);
    expect(FX_LIGHT.length).toBeGreaterThan(0);
    expect(FX_LIGHT_MAX).toBe(10);
    expect(FX_LIGHT.length).toBeLessThanOrEqual(FX_LIGHT_MAX);
  });

  it("b) jeder Eintrag ist ein gültiger PAL-Index mit Hex-Wert, ohne Dubletten", () => {
    for (const idx of FX_LIGHT) {
      expect(Number.isInteger(idx)).toBe(true);
      expect(idx).toBeGreaterThanOrEqual(0);
      expect(idx).toBeLessThan(PAL.length);
      const value = PAL[idx];
      expect(typeof value).toBe("number");
      // 0xRRGGBB: 6 Hex-Stellen, kein Alpha-Kanal, kein 0x000000-Platzhalter.
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThanOrEqual(0xffffff);
    }
    expect(new Set(FX_LIGHT).size).toBe(FX_LIGHT.length);
  });

  it("c) Quell-Pin: keine Hex-Farbtoken außerhalb des PAL-Blocks in palette.ts", () => {
    const src = read("../src/palette.ts");
    const start = src.indexOf("export const PAL = [");
    const end = src.indexOf("] as const;", start);
    expect(start).toBeGreaterThanOrEqual(0);
    expect(end).toBeGreaterThan(start);
    const rest = src.slice(0, start) + src.slice(end + "] as const;".length);
    const hexTokens = rest.match(/0x[0-9a-fA-F]{6}\b/g) ?? [];
    expect(hexTokens).toEqual([]);
    // Der Gruppen-Code selbst bleibt bei Indizes (kein Hex-Token in FX_LIGHT).
    const group = src.slice(src.indexOf("export const FX_LIGHT = ["), src.indexOf("] as const satisfies", src.indexOf("export const FX_LIGHT = [")));
    expect(group).not.toMatch(/0x[0-9a-fA-F]{6}\b/);
  });

  it("d) Rollen-Pin: 9 Töne 12/13/16–22, emberShadow (14) und emberDark (15) nicht enthalten", () => {
    expect([...FX_LIGHT]).toEqual([12, 13, 16, 17, 18, 19, 20, 21, 22]);
    expect(FX_LIGHT).not.toContain(C.emberShadow);
    expect(FX_LIGHT).not.toContain(C.emberDark);
    // Die Namen der gepinnten Indizes bleiben die erwarteten Licht-Töne.
    expect(FX_LIGHT.map((i) => Object.keys(C).find((k) => (C as Record<string, number>)[k] === i))).toEqual([
      "candleWhite",
      "lanternWhite",
      "emberBrown",
      "emberOrange",
      "flame",
      "flameBright",
      "amber",
      "lantern",
      "glow",
    ]);
  });
});
