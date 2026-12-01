/**
 * K2 Lane m11-perf-probe-combat-flag: Vertrag der Perf-Probe
 * `scripts/m11-perf-endgame-burst-probe.mjs`.
 *
 * Hintergrund: die Probe behauptet Endgame-Burst-Kosten der BOT-/Combat-off-Basis.
 * Seit dem Entry-Default (Commit 29295821: `?sim=bind` -> Spieler-Build
 * Kael/flail L1 mit v1-HP-Skalierung) waere `?sim=bind` ohne `combat=0` ein
 * stiller Fehlmess-Aufbau (combatMode === "player").
 *
 * Reine Quell-Assertionen (kein Netzwerk, kein Browser):
 * 1. Die Entry-URL der Probe enthaelt `combat=0` (Kampf aus beim Load).
 * 2. Die Probe liest `combatMode` der Bind-Quelle nach dem Load und bricht ab,
 *    wenn er nicht `null` ist (kein stiller Fehlmess-Lauf).
 * 3. Der Kampf-Modus wird nicht per `evaluate`/Zuweisung nachgebaut.
 */
import { describe, expect, it } from "vitest";
// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt fs/path bereit.
import { readFileSync } from "node:fs";
// @ts-ignore
import { fileURLToPath } from "node:url";

const PROBE_PATH = fileURLToPath(new URL("../scripts/m11-perf-endgame-burst-probe.mjs", import.meta.url));
const SRC = readFileSync(PROBE_PATH, "utf8");

describe("m11-perf-endgame-burst-probe: Combat-off-Vertrag", () => {
  it("laedt den Entry mit sim=bind&combat=0 (Bot-/Combat-off-Basis)", () => {
    const goto = SRC.match(/page\.goto\(`\$\{BASE\}(\/src\/render3d\/index\.html\?[^`]*)`/);
    expect(goto, "page.goto-Zeile mit Entry-URL nicht gefunden").not.toBeNull();
    const url = goto![1];
    expect(url).toContain("sim=bind");
    expect(url).toContain("combat=0");
  });

  it("bricht ab, wenn combatMode beim Start nicht null ist", () => {
    // Liest den Modus von der Bind-Quelle ...
    expect(SRC).toMatch(/__lf3dSimBind\?\.source[\s\S]{0,120}combatMode/);
    // ... speichert ihn im Ergebnis und ...
    expect(SRC).toContain("result.combatModeAtLoad");
    // ... wirft bei jedem anderen Wert (Spieler-/Bot-Modus) einen Abbruch.
    expect(SRC).toMatch(/combatModeAtLoad\s*!==\s*null/);
    expect(SRC).toMatch(/throw new Error\(\s*`Probe-Abbruch:[^`]*combatMode/);
  });

  it("baut den Kampf-Modus nicht per Zuweisung/evaluate nach", () => {
    // Kein Schreiben von combatMode (weder auf der Quelle noch sonst):
    expect(SRC).not.toMatch(/\.combatMode\s*=/);
    // Die URL ist der einzige Ort, an dem der Modus gewaehlt wird.
    expect(SRC).not.toMatch(/enableBindCombat\s*\(/);
  });

  it("aktiviert den Kampf erst nach dem Vorspulen ueber den Ctor-Pfad der Quelle", () => {
    // Hook liegt im GUARD_PATCH und nutzt buildWeapons (ctor-Pfad), nicht eine
    // nachgebaute Waffenliste.
    expect(SRC).toContain("window.__lfEnableCombat");
    expect(SRC).toMatch(/__lfEnableCombat[\s\S]{0,200}buildWeapons\(\)/);
    // Reihenfolge im Ablauf: Fast-Forward -> Scale 1 -> Kampf an.
    const ff = SRC.indexOf("while (Date.now() - ffT0 < FF_TIMEOUT)");
    const enable = SRC.indexOf("result.combatEnabled = await page.evaluate(() => window.__lfEnableCombat())");
    expect(ff).toBeGreaterThan(-1);
    expect(enable).toBeGreaterThan(ff);
  });
});
