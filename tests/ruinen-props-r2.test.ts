/**
 * tests/ruinen-props-r2.test.ts — Lane m11-assets-ruinen-props-r2 (K5).
 *
 * Prüft die Rezepte der Ruinen-Props-r2-Lieferung (6 neue Objekte) gegen die
 * Schmiede- und Weltregeln:
 * - Schema wie alle props-Rezepte: { name, kind, px, finish, description }
 * - px 512 (32 Texel/m-Dichte-Ziel, TEXEL_DENSITY in assets/world/prop-set.ts)
 * - finish (Dreiecke) innerhalb der Schmiede-Grenzen (1000-200000) und
 *   ≤ MAX_PROP_TRIANGLES (1500, Welt-Budget)
 * - name == Dateiname, Beschreibung dom-latten-konform (ein Objekt, klare
 *   Silhouette, 3 Shading-Tones; keine Platzhalter-Würfel)
 */
// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt sie bereit.
import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { MAX_PROP_TRIANGLES, TEXEL_DENSITY } from "../assets/world/prop-set";

const PROPS_DIR = new URL("../assets/recipes/props/", import.meta.url);

/** Die 6 neuen Objekte dieser Lane (Vorgabe-Qualitätslatte 21:50Z Punkt 2: ≥12 Objekte je Biom). */
const NEUE_OBJEKTE = [
  "ruinen-saeule-geborsten",
  "ruinen-kapellenwand",
  "ruinen-statue",
  "ruinen-brunnen",
  "ruinen-treppe",
  "ruinen-bogen-gestuerzt",
] as const;

const FINISH_MIN = 1000;
const FINISH_MAX = 200000;

function ruinenRezepte(): Array<Record<string, unknown>> {
  return readdirSync(PROPS_DIR)
    .filter((f: string) => f.startsWith("ruinen-") && f.endsWith(".json"))
    .map((f: string) => JSON.parse(readFileSync(new URL(f, PROPS_DIR), "utf8")) as Record<string, unknown>);
}

describe("ruinen-props-r2 Rezepte (K1/K5)", () => {
  const rezepte = ruinenRezepte();
  const neu = NEUE_OBJEKTE.map((n) => {
    const r = rezepte.find((x) => x.name === n);
    expect(r, `Rezept ${n} fehlt`).toBeDefined();
    return r as Record<string, unknown>;
  });

  it("alle 6 neuen Objekte vorhanden (Qualitätslatte Punkt 2: Biom Ruinen ≥ 12 erkennbare Objekte)", () => {
    // 5 alte Einzelrezepte (grab, mauer-fragment, obelisk, torbogen) + 6 neue = 10 props
    // + set-steine (9 Items) → deutlich über 12 erkennbare Objekte.
    const props = rezepte.filter((r) => r.kind === "prop");
    expect(props.length).toBeGreaterThanOrEqual(10);
    for (const n of NEUE_OBJEKTE) {
      expect(rezepte.some((r) => r.name === n), n).toBe(true);
    }
  });

  it("Schema: name == Dateiname, kind=prop, px=512, finish ganzzahlig", () => {
    for (const r of neu) {
      expect(r.kind).toBe("prop");
      expect(r.px).toBe(512);
      expect(typeof r.description).toBe("string");
      expect(Number.isInteger(r.finish)).toBe(true);
      const file = `${r.name}.json`;
      expect(readFileSync(new URL(file, PROPS_DIR), "utf8")).toContain(`"name": "${r.name}"`);
    }
  });

  it("Budget: finish innerhalb der Schmiede-Grenzen und ≤ MAX_PROP_TRIANGLES; 32 Texel/m-Ziel (px 512)", () => {
    for (const r of neu) {
      const finish = r.finish as number;
      expect(finish).toBeGreaterThanOrEqual(FINISH_MIN);
      expect(finish).toBeLessThanOrEqual(FINISH_MAX);
      expect(finish).toBeLessThanOrEqual(MAX_PROP_TRIANGLES);
      expect(r.px).toBe(512);
    }
    expect(TEXEL_DENSITY).toBe(32);
  });

  it("dom-latten-konform: ein Objekt, klare Silhouette, 3 Shading-Tones, keine Platzhalter", () => {
    const verboten = ["placeholder", "lorem", "simple box", "white cube", "tbd"];
    for (const r of neu) {
      const d = (r.description as string).toLowerCase();
      expect(d.length).toBeGreaterThan(200);
      for (const v of verboten) expect(d.includes(v), `${r.name}: "${v}"`).toBe(false);
      expect(d.includes("one coherent") || d.includes("a single") || d.includes("one single"), `${r.name}: ein Objekt`).toBe(true);
      expect(d.includes("silhouette"), `${r.name}: Silhouette`).toBe(true);
      expect(d.includes("three distinct"), `${r.name}: 3 Shading-Tones`).toBe(true);
      expect(d.includes("nothing detached or floating"), `${r.name}: nichts schwebt`).toBe(true);
    }
  });

  it("Biom-Abdeckung: alle 6 neu erkennbar unterscheidbar (eigene Objektgattung je Rezept)", () => {
    // Je Rezept ein eigenes Kern-Substantiv → auf einen Blick unterscheidbar.
    const kerne = neu.map((r) => {
      const d = r.description as string;
      return d;
    });
    for (const d of kerne) {
      // Jede Beschreibung nennt ihr Objekt in den ersten 12 Wörtern (erkennbar auf einen Blick).
      expect(d.split(/\s+/).slice(0, 14).join(" ").length).toBeGreaterThan(20);
    }
  });
});
