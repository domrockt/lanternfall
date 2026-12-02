/**
 * tests/m11-look-lut-default-aus.test.ts — Vertrag der Lane
 * m11-look-lut-default-aus (Board #34808): Paletten-LUT ist im Default AUS,
 * `?lut=1` ist das Opt-in, `?lut=0` bleibt explizit AUS.
 *
 * Warum dieser Vertrag (nicht Ist-Verhalten): die Lane m11-look-paletten-lut
 * hat den Merge mit der Bedingung „Default `?lut=0`" freigegeben
 * (docs/lanes/m11-look-paletten-lut.md, Board #33961) — der Merge landete als
 * Fast-Path ohne diesen Schritt und lieferte die mit AD 2,0/2,5 benotete,
 * flachere/grünere Optik aus (K0-Beleg: Default ≡ `?lut=1` bitgleich,
 * palette_pct 100 %, luma 52,4, green 78,4 %, flat_run 45,4 %).
 *
 * Geprüft wird:
 *  - Default (leere Query, keine Query, unbekannte Werte) ⇒ AUS;
 *  - `?lut=1` ⇒ AN (LUT bleibt erreichbar, Opt-in);
 *  - `?lut=0` ⇒ AUS (expliziter Abschaltpfad, unverändert);
 *  - der Init-Pfad in post.ts setzt `uLutOn` aus genau diesem Wert (kein
 *    hart verdrahtetes `true` — sonst wäre der Default-Flip wirkungslos).
 */
import { describe, expect, it } from "vitest";
// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt fs/path bereit.
import { readFileSync } from "node:fs";
// @ts-ignore
import { resolve } from "node:path";
import { resolveLutEnabled } from "../src/render3d/paletteLut";

declare const __dirname: string;

describe("resolveLutEnabled — Default AUS, ?lut=1 Opt-in", () => {
  it("leere Query und fehlende Angabe sind AUS", () => {
    expect(resolveLutEnabled("")).toBe(false);
    expect(resolveLutEnabled("?")).toBe(false);
  });

  it("?lut=1 ist das Opt-in", () => {
    expect(resolveLutEnabled("?lut=1")).toBe(true);
    expect(resolveLutEnabled("?r=three&lut=1&sim=bind")).toBe(true);
  });

  it("?lut=0 bleibt explizit AUS", () => {
    expect(resolveLutEnabled("?lut=0")).toBe(false);
    expect(resolveLutEnabled("?r=three&lut=0&sim=bind")).toBe(false);
  });

  it("unbekannte/ungültige Werte fallen auf AUS (kein stilles Opt-in)", () => {
    expect(resolveLutEnabled("?lut=")).toBe(false);
    expect(resolveLutEnabled("?lut=true")).toBe(false);
    expect(resolveLutEnabled("?lut=on")).toBe(false);
    expect(resolveLutEnabled("?lut=0&lut=1")).toBe(false); // erster Wert gilt
  });

  it("ohne location (Node/Server) ist der Default AUS", () => {
    // Vitest läuft in Node: `location` existiert nicht → Fallback-Zweig.
    expect(resolveLutEnabled()).toBe(false);
  });
});

describe("Init-Pfad — uLutOn folgt resolveLutEnabled (kein hartes true)", () => {
  const src = readFileSync(resolve(__dirname, "../src/render3d/post.ts"), "utf8");

  it("Composite-Uniform startet aus lutEnabled = resolveLutEnabled()", () => {
    expect(src).toContain("private readonly lutEnabled = resolveLutEnabled();");
    expect(src).toContain("uLutOn: { value: this.lutEnabled ? 1.0 : 0.0 }");
  });

  it("der Abschalt-Zweig im Shader bleibt uLutOn-gesteuert", () => {
    expect(src).toContain("if (uLutOn > 0.5) {");
  });
});
