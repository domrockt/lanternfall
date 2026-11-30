/**
 * Lane m11-render3d-evo-hint-wiring — Tests (K4).
 *
 * Befund (m11-render3d-hud-gesamt-abnahme, K3 Beobachtung 2 + AD-Restpunkt 2):
 * die Evo-Hint-Zone im v2-HUD war stumm — demoHudCoreState setzt `evolutionReady`
 * nicht und die sim=bind-Quelle (main.ts hudSource) ebenfalls nicht.
 *
 * Diese Lane pinnt NUR ihre Verkabelung:
 * - Bind-Pfad: hudSource liefert `evolutionReady` aus der echten Build-SSOT
 *   (evolutionReadyList über powerupsLayer.build, Signatur-Cache, Muster UI.ts
 *   hudCache.buildSig) — mit funktionalem Test über die echte Progressions-API
 *   (applyOffer, derselbe Pfad wie in scripts/m11-evo-hint-probe.mjs).
 * - Reset vertraglich ABGELEITET: nach applyEvolution (Annahme) verschwindet
 *   der Pfad aus evolvableList → Zeilen weg. Kein erfundener Timeout, kein
 *   Ghost-Zustand (Vertrag hud-core: fehlt/leer → keine Zeilen).
 * - Demo-Pfad (?mock=1): __lf3d.evoHint set/clear/ready (Präzedenz grantXp);
 *   im Bind-Pfad gewinnt die echte Build-SSOT (kein Vermischen).
 *
 * FREMD-Bereich src/ui/hud-core.ts wird nur GELESEN/gepinnt, nie geändert.
 * Bestehende HUD-Tests (hud-bind, hud-levelup-panel, hud-boss-banner,
 * hud-gesamt) bleiben unberührt.
 */
import { describe, expect, it } from "vitest";
// @ts-ignore — Node-Typen (Muster tests/render3d-levelup-anschluss.test.ts)
import { readFileSync } from "node:fs";
// @ts-ignore
import { fileURLToPath } from "node:url";
import * as THREE from "three";
import { POWERUP_OFFER_SEED, PowerupsLayer } from "../src/render3d/powerups";
import { applyEvolution } from "../src/sim/systems-progression";
import { evolutionReadyList } from "../src/logic/evolution";
import { hudEvoHintLines, type EvoReadyItem } from "../src/ui/hud-core";

const MAIN_SOURCE = readFileSync(
  fileURLToPath(new URL("../src/render3d/main.ts", import.meta.url)),
  "utf8",
);

/** Ableitung wie main.ts hudSource (Bind-Pfad): Build-SSOT → {name}-Items. */
function deriveEvoReady(layer: PowerupsLayer): EvoReadyItem[] {
  return evolutionReadyList(
    layer.build.weapons, layer.build.passives,
  ).map((e) => ({ name: e.name }));
}

function newLayer(): PowerupsLayer {
  return new PowerupsLayer(new THREE.Scene(), {
    texture: new THREE.Texture(), // Node-Pfad: neutrale Textur (Muster Test)
    heightAt: () => 0,
    offerSeed: POWERUP_OFFER_SEED,
  });
}

describe("m11-render3d-evo-hint-wiring: Bind-Pfad (echte Build-SSOT)", () => {
  it("Kanal verdrahtet: bereiter Evolutionspfad (echte applyOffer-Grants) → Hint-Zeilen", () => {
    const layer = newLayer();
    // Leer zu Run-Beginn → Zone leer (Vertrag hud-core: fehlt/leer → keine Zeilen).
    expect(hudEvoHintLines(deriveEvoReady(layer))).toEqual([]);

    // Echter Pfad über die Progressions-API (wie Probe): Glutfunke Stufe 8 +
    // Tome Stufe 1 → evolutionReadyList = [Phönixschwarm].
    layer.applyOffer({
      kind: "weapon", id: "ember", name: "Glutfunke", description: "",
      level: 8, isNew: true, iconColor: 18,
    });
    layer.applyOffer({
      kind: "passive", id: "tome", name: "Tome", description: "",
      level: 1, isNew: true, iconColor: 0,
    });
    const items = deriveEvoReady(layer);
    expect(items.map((e) => e.name)).toEqual(["Phönixschwarm"]);
    expect(hudEvoHintLines(items)).toEqual(["EVOLUTION BEREIT", "PHÖNIXSCHWARM"]);
  });

  it("Reset nach Annahme (abgeleitet, kein Ghost): applyEvolution entfernt die Zeilen", () => {
    const layer = newLayer();
    layer.applyOffer({
      kind: "weapon", id: "ember", name: "Glutfunke", description: "",
      level: 8, isNew: true, iconColor: 18,
    });
    layer.applyOffer({
      kind: "passive", id: "tome", name: "Tome", description: "",
      level: 1, isNew: true, iconColor: 0,
    });
    expect(deriveEvoReady(layer).length).toBe(1);

    // Annahme: Evolution ersetzt die Basiswaffe im Slot (applyEvolution).
    const evolved = applyEvolution(layer.build, "phoenix");
    expect(evolved.weapons.some((w) => w.id === "phoenix")).toBe(true);
    const after = evolutionReadyList(evolved.weapons, evolved.passives)
      .map((e) => ({ name: e.name }));
    expect(after).toEqual([]);
    expect(hudEvoHintLines(after)).toEqual([]);
  });

  it("Zwei bereite Pfade → Zähl-Zeilen (Vertrag hudEvoHintLines, Grenzfall)", () => {
    const layer = newLayer();
    layer.applyOffer({
      kind: "weapon", id: "ember", name: "Glutfunke", description: "",
      level: 8, isNew: true, iconColor: 18,
    });
    layer.applyOffer({
      kind: "weapon", id: "frost", name: "Frostnova", description: "",
      level: 8, isNew: true, iconColor: 12,
    });
    layer.applyOffer({
      kind: "passive", id: "tome", name: "Tome", description: "",
      level: 1, isNew: true, iconColor: 0,
    });
    layer.applyOffer({
      kind: "passive", id: "hourglass", name: "Hourglass", description: "",
      level: 1, isNew: true, iconColor: 0,
    });
    const names = deriveEvoReady(layer).map((e) => e.name);
    expect(names).toContain("Phönixschwarm");
    expect(names).toContain("Ewiger Winter");
    const lines = hudEvoHintLines(deriveEvoReady(layer));
    expect(lines[0]).toBe("EVOLUTION BEREIT (2)");
    expect(lines[1]).toMatch(/^U\.A\. /);
  });
});

describe("m11-render3d-evo-hint-wiring: Verkabelungs-Pins main.ts (Muster levelup-anschluss)", () => {
  it("hudSource (Bind) liefert evolutionReady aus der Build-SSOT mit Signatur-Cache", () => {
    // Bind-Pfad: evolutionReady hängt an der Ableitung aus powerupsLayer.build.
    expect(MAIN_SOURCE).toMatch(/evolutionReady:\s*liveEvoReadyItems\(\)/);
    // Signatur-Cache (Muster UI.ts hudCache.buildSig): Neuberechnung nur bei
    // Build-Änderung, keine Neuberechnung im stehenden Frame (die Signatur
    // selbst kostet je Frame zwei kleine Joins — Muster UI.ts).
    expect(MAIN_SOURCE).toMatch(/let evoReadySig/);
    expect(MAIN_SOURCE).toMatch(/if\s*\(sig !== evoReadySig\)/);
    expect(MAIN_SOURCE).toMatch(
      /evolutionReadyList\(\s*powerupsLayer\.build\.weapons,\s*powerupsLayer\.build\.passives,?\s*\)/,
    );
  });

  it("Demo-Pfad: __lf3d.evoHint-Hook (set/clear/ready), Override nur ohne Bindung", () => {
    expect(MAIN_SOURCE).toMatch(/evoHint:\s*\{/);
    expect(MAIN_SOURCE).toMatch(/set:\s*\(names: string\[\]\)/);
    expect(MAIN_SOURCE).toMatch(/clear:\s*\(\)/);
    // ready() liest den WIRKSAMEN Zustand: Bind-Pfad → echte Liste.
    expect(MAIN_SOURCE).toMatch(/bindSource\s*\?\s*liveEvoReadyItems\(\)/);
    // Demo-Override greift NUR ohne Bindung, am einzigen Verbrauchspunkt
    // (Frame-Loop); der Demo-Fallback der hudSource bleibt unverändert
    // (Wächter main-bossmirror-live bleibt unangetastet grün).
    expect(MAIN_SOURCE).toMatch(
      /lastHudState = !bindSource && demoEvolutionReady\s*\?\s*\{ \.\.\.lastHudState, evolutionReady: demoEvolutionReady \}\s*: lastHudState;/,
    );
  });

  it("Kein Ghost/Timeout: kein Timer in der Evo-Verkabelung (Reset ist abgeleitet)", () => {
    // Der Ableitungsblock enthält kein setTimeout/Interval — der Reset kommt
    // aus dem Build (applyEvolution), nie aus einer Wanduhr.
    const block = MAIN_SOURCE.slice(
      MAIN_SOURCE.indexOf("let evoReadySig"),
      MAIN_SOURCE.indexOf("const hudSource"),
    );
    expect(block).not.toMatch(/setTimeout|setInterval/);
    expect(block).toMatch(/evolutionReadyList\(/);
  });
});
