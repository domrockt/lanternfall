/**
 * Rezept-Pin für das Mira-v5-Re-Render (m11-assets-mira-rerender):
 * Der Hexenhut-/Sprenkel-Prior der Schmiede wird durch Trigger-Wörter im Rezept-Prompt
 * aktiviert (Lehren: 'witch' → Hexenhut, 'freckles' → Sprenkel-Rauschen, Verbots-Klauseln
 * überstimmen den Prior nicht). Diese Tests pinnen die Rezept-Korrekturen, damit kein
 * künftiger Edit die Trigger zurückbringt (Muster der figures-Lanes).
 * Rezept: assets/recipes/mira.json (Claim dieser Lane; Briefing-Pfad 'figures/mira.json'
 * existiert nicht — dokumentiert in docs/lanes/m11-assets-mira-rerender.md K1).
 */
// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt fs bereit.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const recipe = JSON.parse(
  // @ts-ignore — s. o.
  readFileSync(new URL("../assets/recipes/mira.json", import.meta.url), "utf8"),
) as { name: string; description: string; move: string; px: number; dirs: number; frames: number; elev: number };

/** Hexenhut-Trigger: Diese Vokabeln haben in mira v1–v3 den Hut-/Kegel-Prior aktiviert. */
const HOOD_TRIGGER = /witch|hat\b|\bcone\b|pointed|hood|cowl/i;
/** Sprenkel-Trigger: 'freckles' im Rezept erzeugte Sprenkel-Rauschen auf Haut (mira v4, FAIL 3/5). */
const FRECKLE_TRIGGER = /freckl/i;
/** Worker-Guard-Verletzung: 'hanging' war die Root-Cause des forge_worker-Crashs (mira v1). */
const DANGLING_TRIGGER = /hanging/i;

describe("mira.json Rezept v5 (m11-assets-mira-rerender)", () => {
  it("beschreibt Mira als unbedecktes Dorf-Mädchen (Kapuzen-freier Ansatz a, r3-PASS bleibt)", () => {
    expect(recipe.name).toBe("mira");
    expect(recipe.description).toContain("village girl");
    expect(recipe.description).toContain("large head");
    expect(recipe.description).toContain("completely uncovered");
    // Hexenhut-/Kegel-Trigger-Wörter dürfen NICHT zurückkommen (auch nicht als Verbots-Klausel):
    expect(recipe.description).not.toMatch(HOOD_TRIGGER);
  });

  it("enthält keinen Sprenkel-Trigger ('freckles' raus, positive uniform-tone Haut-Vokabeln rein)", () => {
    expect(recipe.description).not.toMatch(FRECKLE_TRIGGER);
    expect(recipe.description).toContain("smooth even warm honey skin");
    expect(recipe.description).toContain("one uniform warm tone");
  });

  it("hält die Worker-Sicherheit (Laterne als fester Kleid-Teil, kein hängendes Objekt)", () => {
    expect(recipe.description).toContain("as part of her dress fabric");
    // 'hanging from her belt' war die Root-Cause des Worker-Crashs (KeyError 'animated', mira v1);
    // v4/v5 rendern ohne die explizite Guard-Klausel durch (Jobs 83ec/cd18) — der Pin verbietet das Muster.
    expect(recipe.description).not.toMatch(DANGLING_TRIGGER);
  });

  it("hält den Sheet-Vertrag (8 Richtungen × 8 Walk-Frames, px:512, elev 35)", () => {
    expect(recipe.move).toBe("walk");
    expect(recipe.dirs).toBe(8);
    expect(recipe.frames).toBe(8);
    expect(recipe.px).toBe(512);
    expect(recipe.elev).toBe(35);
  });

  it("hält die Kael-v2-Beweis-Vokabeln (explizite Töne, 'no speckles' im Stoff-Satz)", () => {
    expect(recipe.description).toContain("three distinct shading tones");
    expect(recipe.description).toContain("no speckles");
    expect(recipe.description).toContain("clear bold silhouette");
    expect(recipe.description).toContain("bright well-lit vibrant colors");
  });
});
